/**
 * Web Push, with nothing but node:crypto: a message encrypted for one
 * browser (RFC 8291, "aes128gcm"), signed for the push service with the
 * site's VAPID key (RFC 8292), and posted to the subscription's endpoint
 * (RFC 8030).
 *
 * The browser made a key pair and a secret when it subscribed, and gave us
 * the public half and the secret. Each message gets a key pair of its own;
 * the two pairs agree on a shared secret, which with the browser's secret
 * and a random salt makes the key the message is sealed with. Only that
 * browser can open it: the push service carries it without being able to
 * read it.
 *
 * The VAPID key pair is the site's: its public half is built into the site
 * (PUBLIC_VAPID_KEY), and a browser subscribes against it, so a push service
 * takes messages for that subscription only when they are signed with the
 * private half (VAPID_PRIVATE_KEY, in consumer/.env). Change the pair and
 * every device has to subscribe again.
 */

import {
	createCipheriv,
	createECDH,
	createPrivateKey,
	generateKeyPairSync,
	hkdfSync,
	randomBytes,
	sign
} from 'node:crypto';
import { isPushEndpoint } from './names.ts';

export const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
export const fromB64url = (text: string) => Buffer.from(text, 'base64url');

/** The site's VAPID keys: the public half as a browser takes it (65 bytes), the private half as 32. Both base64url. */
export type VapidKeys = { publicKey: string; privateKey: string };

/** A new VAPID key pair, for `consumer/main.ts vapid`. */
export function makeVapidKeys(): VapidKeys {
	const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = privateKey.export({ format: 'jwk' });
	const publicKey = Buffer.concat([
		Buffer.from([4]),
		fromB64url(jwk.x as string),
		fromB64url(jwk.y as string)
	]);
	return { publicKey: b64url(publicKey), privateKey: jwk.d as string };
}

/** Whether a pair is one: a 65-byte P-256 point and its 32-byte private key, which make each other. */
export function checkVapidKeys(keys: VapidKeys): string | null {
	const pub = fromB64url(keys.publicKey);
	const priv = fromB64url(keys.privateKey);
	if (pub.length !== 65 || pub[0] !== 4) return 'VAPID_PUBLIC_KEY is not a 65-byte P-256 key';
	if (priv.length !== 32) return 'VAPID_PRIVATE_KEY is not a 32-byte P-256 key';
	try {
		const ecdh = createECDH('prime256v1');
		ecdh.setPrivateKey(priv);
		if (!ecdh.getPublicKey().equals(pub))
			return 'VAPID_PUBLIC_KEY is not the private key’s public half';
	} catch {
		return 'VAPID_PRIVATE_KEY is not a P-256 key';
	}
	return null;
}

/** The record size written in the header; one record holds anything a push can carry. */
const RECORD = 4096;

/**
 * Seal `plaintext` for one browser (RFC 8291 §3.4, with RFC 8188's one
 * record). `salt` and `senderPrivate` are for the RFC's worked example;
 * leave them out and they are random, as they must be.
 */
export function encrypt(
	plaintext: Uint8Array,
	p256dh: string,
	auth: string,
	fixed: { salt?: Uint8Array; senderPrivate?: Uint8Array } = {}
): Buffer {
	const uaPublic = fromB64url(p256dh);
	const authSecret = fromB64url(auth);
	if (uaPublic.length !== 65 || uaPublic[0] !== 4)
		throw new Error('p256dh is not a P-256 public key');
	if (authSecret.length < 16) throw new Error('auth is shorter than 16 bytes');

	const sender = createECDH('prime256v1');
	if (fixed.senderPrivate) sender.setPrivateKey(fixed.senderPrivate);
	else sender.generateKeys();
	const asPublic = sender.getPublicKey();
	const shared = sender.computeSecret(uaPublic);
	const salt = fixed.salt ? Buffer.from(fixed.salt) : randomBytes(16);

	// The browser's secret folded into the shared one, then the content key and nonce from that.
	const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
	const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, keyInfo, 32));
	const cek = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
	);
	const nonce = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
	);

	// One record, the last: the text, then 0x02 to say it is the last.
	if (plaintext.length + 1 + 16 > RECORD) throw new Error('The message is too long for one push');
	const cipher = createCipheriv('aes-128-gcm', cek, nonce);
	const sealed = Buffer.concat([
		cipher.update(plaintext),
		cipher.update(Buffer.from([2])),
		cipher.final()
	]);

	const header = Buffer.alloc(16 + 4 + 1);
	salt.copy(header, 0);
	header.writeUInt32BE(RECORD, 16);
	header.writeUInt8(asPublic.length, 20);
	return Buffer.concat([header, asPublic, sealed, cipher.getAuthTag()]);
}

/** How long a VAPID token is good for. RFC 8292 allows a day; the services ask for no more. */
const VAPID_LIFETIME_S = 12 * 60 * 60;

/** The Authorization header for one push service (RFC 8292 §3): a token for its origin, and our public key. */
export function vapidAuthorization(
	endpoint: string,
	keys: VapidKeys,
	subject: string,
	now = Date.now()
): string {
	const pub = fromB64url(keys.publicKey);
	const key = createPrivateKey({
		key: {
			kty: 'EC',
			crv: 'P-256',
			x: b64url(pub.subarray(1, 33)),
			y: b64url(pub.subarray(33, 65)),
			d: keys.privateKey
		},
		format: 'jwk'
	});
	const part = (o: object) => b64url(Buffer.from(JSON.stringify(o)));
	const input = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
		aud: new URL(endpoint).origin,
		exp: Math.floor(now / 1000) + VAPID_LIFETIME_S,
		sub: subject
	})}`;
	const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
	return `vapid t=${input}.${b64url(signature)}, k=${keys.publicKey}`;
}

export type Subscription = { endpoint: string; p256dh: string; auth: string };

/** What a push service said: taken, gone for good (the device unsubscribed), or failed for now. */
export type Sent = { endpoint: string; ok: boolean; gone: boolean; status: number };

export type SendOptions = {
	keys: VapidKeys;
	/** Who runs the sender, for the push services: a mailto: or https: address. */
	subject: string;
	/** How long a push service keeps the message for a device that is off, in seconds. */
	ttl?: number;
	urgency?: 'very-low' | 'low' | 'normal' | 'high';
	fetch?: typeof fetch;
};

/** Send one message to one device. Never throws: what happened is in the answer. */
export async function sendPush(
	sub: Subscription,
	message: object,
	options: SendOptions
): Promise<Sent> {
	const { endpoint } = sub;
	// The same check the database made; anything else is never called.
	if (!isPushEndpoint(endpoint)) return { endpoint, ok: false, gone: true, status: 0 };
	let body: Buffer;
	try {
		body = encrypt(Buffer.from(JSON.stringify(message)), sub.p256dh, sub.auth);
	} catch {
		// Keys no browser would make: nothing will ever reach it.
		return { endpoint, ok: false, gone: true, status: 0 };
	}
	try {
		const res = await (options.fetch ?? fetch)(endpoint, {
			method: 'POST',
			headers: {
				'Content-Encoding': 'aes128gcm',
				'Content-Type': 'application/octet-stream',
				TTL: String(options.ttl ?? 24 * 60 * 60),
				Urgency: options.urgency ?? 'normal',
				Authorization: vapidAuthorization(endpoint, options.keys, options.subject)
			},
			body: body as BodyInit,
			redirect: 'error',
			signal: AbortSignal.timeout(20_000)
		});
		await res.body?.cancel().catch(() => {});
		return {
			endpoint,
			ok: res.status >= 200 && res.status < 300,
			gone: res.status === 404 || res.status === 410,
			status: res.status
		};
	} catch {
		return { endpoint, ok: false, gone: false, status: 0 };
	}
}
