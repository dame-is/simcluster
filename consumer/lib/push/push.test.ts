import {
	createDecipheriv,
	createECDH,
	createPublicKey,
	generateKeyPairSync,
	hkdfSync,
	sign,
	verify,
	type ECDH
} from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANNOUNCERS } from '#lib/atproto/config.ts';
import * as site from '#lib/push/config.ts';
import { roomById } from '#lib/rooms.ts';
import { CHANNELS, channelName } from '#lib/talk/channels.ts';
import { SITE_NAME } from '#lib/site.ts';
import { DEFAULT_ANNOUNCERS, readConfig } from '../config.ts';
import type { Log } from '../log.ts';
import { StoreError } from '../store.ts';
import {
	ASK_AGAIN_MS,
	PROOF_WAIT_MS,
	PushClock,
	RELAY_STALE_MS,
	ROUND_WAIT_MS,
	SEND_AGAIN_MS
} from './clock.ts';
import * as names from './names.ts';
import {
	announcementMessage,
	clip,
	declared,
	eventMessage,
	freshAnnouncements,
	inChannel,
	reasonFor,
	digestPush,
	newIn,
	newsPush,
	relayMessage,
	type EventRow
} from './messages.ts';
import { claimedHandle, handleNames, verifiedHandle } from './handles.ts';
import { base58, checkProof, methodKey, signingKey } from './proof.ts';
import {
	checkVapidKeys,
	encrypt,
	fromB64url,
	makeVapidKeys,
	sendPush,
	vapidAuthorization
} from './webpush.ts';

const quiet: Log = { debug() {}, info() {}, warn() {}, error() {} };
const unwrap = (s: string) => s.replace(/\s+/g, '');

/** What a browser makes of a push sealed for it (RFC 8291 §3.4, from the other side). */
function open(body: Buffer, browser: ECDH, auth: Buffer): Buffer {
	const salt = body.subarray(0, 16);
	const idlen = body[20];
	const asPublic = body.subarray(21, 21 + idlen);
	const sealed = body.subarray(21 + idlen);
	const shared = browser.computeSecret(asPublic);
	const info = Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), asPublic]);
	const ikm = Buffer.from(hkdfSync('sha256', shared, auth, info, 32));
	const cek = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
	);
	const nonce = Buffer.from(
		hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
	);
	const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
	decipher.setAuthTag(sealed.subarray(sealed.length - 16));
	return Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
}

// ── Encryption ──

describe('encrypting a push (RFC 8291)', () => {
	it('gives the RFC’s worked example, byte for byte', () => {
		// RFC 8291, section 5 and appendix A.
		const body = encrypt(
			Buffer.from('When I grow up, I want to be a watermelon'),
			unwrap(`BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcx
				aOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4`),
			'BTBZMqHH6r4Tts7J_aSIgg',
			{
				salt: fromB64url('DGv6ra1nlYgDCS1FRnbzlw'),
				senderPrivate: fromB64url('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')
			}
		);
		expect(body.toString('base64url')).toBe(
			unwrap(`DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml
				mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT
				pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN`)
		);
	});

	it('can be opened by the browser it is for, and has a fresh salt and key each time', () => {
		const browser = createECDH('prime256v1');
		browser.generateKeys();
		const auth = Buffer.from('0123456789abcdef');
		const text = JSON.stringify({ title: 'Ada replied to you', body: 'ünïcödé 🎉' });
		const one = encrypt(
			Buffer.from(text),
			browser.getPublicKey().toString('base64url'),
			auth.toString('base64url')
		);
		const two = encrypt(
			Buffer.from(text),
			browser.getPublicKey().toString('base64url'),
			auth.toString('base64url')
		);
		expect(one.subarray(0, 16).equals(two.subarray(0, 16))).toBe(false);

		expect(one.readUInt32BE(16)).toBe(4096);
		const opened = open(one, browser, auth);
		expect(opened[opened.length - 1]).toBe(2);
		expect(opened.subarray(0, -1).toString('utf8')).toBe(text);
	});

	it('refuses keys no browser makes, and a message too long for one push', () => {
		const browser = createECDH('prime256v1');
		browser.generateKeys();
		const p256dh = browser.getPublicKey().toString('base64url');
		expect(() => encrypt(Buffer.from('x'), 'AAAA', 'BTBZMqHH6r4Tts7J_aSIgg')).toThrow();
		expect(() => encrypt(Buffer.from('x'), p256dh, 'short')).toThrow();
		expect(() => encrypt(Buffer.alloc(5000), p256dh, 'BTBZMqHH6r4Tts7J_aSIgg')).toThrow(/too long/);
	});
});

// ── VAPID ──

describe('the VAPID keys and token', () => {
	it('makes a pair that fits, and finds pairs that don’t', () => {
		const keys = makeVapidKeys();
		expect(checkVapidKeys(keys)).toBeNull();
		expect(fromB64url(keys.publicKey)).toHaveLength(65);
		expect(checkVapidKeys({ ...keys, publicKey: makeVapidKeys().publicKey })).toMatch(
			/public half/
		);
		expect(checkVapidKeys({ ...keys, privateKey: 'abc' })).toMatch(/32-byte/);
	});

	it('signs a token for the push service’s origin that the public key verifies', () => {
		const keys = makeVapidKeys();
		const now = Date.UTC(2026, 11, 21);
		const header = vapidAuthorization(
			'https://fcm.googleapis.com/fcm/send/abc',
			keys,
			'https://example.com',
			now
		);
		const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
		expect(k).toBe(keys.publicKey);
		const [h, p, s] = token.split('.');
		expect(JSON.parse(fromB64url(h).toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
		const claims = JSON.parse(fromB64url(p).toString());
		expect(claims.aud).toBe('https://fcm.googleapis.com');
		expect(claims.sub).toBe('https://example.com');
		expect(claims.exp - now / 1000).toBeLessThanOrEqual(24 * 60 * 60);
		const pub = fromB64url(keys.publicKey);
		const key = createPublicKey({
			key: {
				kty: 'EC',
				crv: 'P-256',
				x: pub.subarray(1, 33).toString('base64url'),
				y: pub.subarray(33).toString('base64url')
			},
			format: 'jwk'
		});
		expect(
			verify('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }, fromB64url(s))
		).toBe(true);
	});
});

// ── Sending ──

describe('sending one push', () => {
	const browser = createECDH('prime256v1');
	browser.generateKeys();
	const sub = (endpoint: string) => ({
		endpoint,
		p256dh: browser.getPublicKey().toString('base64url'),
		auth: 'BTBZMqHH6r4Tts7J_aSIgg'
	});
	const keys = makeVapidKeys();

	it('posts the sealed message with the headers push services want', async () => {
		let asked: { url: string; init: RequestInit } | null = null;
		const sent = await sendPush(
			sub('https://web.push.apple.com/abc'),
			{ title: 'Hi' },
			{
				keys,
				subject: 'https://example.com',
				urgency: 'high',
				fetch: (async (url: string, init: RequestInit) => {
					asked = { url, init };
					return new Response(null, { status: 201 });
				}) as typeof fetch
			}
		);
		expect(sent).toEqual({
			endpoint: 'https://web.push.apple.com/abc',
			ok: true,
			gone: false,
			status: 201
		});
		const headers = asked!.init.headers as Record<string, string>;
		expect(headers['Content-Encoding']).toBe('aes128gcm');
		expect(headers.Urgency).toBe('high');
		expect(headers.TTL).toBe('86400');
		expect(headers.Authorization).toMatch(/^vapid t=.+, k=/);
		expect(asked!.init.redirect).toBe('error');
	});

	it('reads 404 and 410 as gone, and anything else as failed for now', async () => {
		const answer = (status: number) =>
			sendPush(
				sub('https://fcm.googleapis.com/fcm/send/x'),
				{ title: 'Hi' },
				{
					keys,
					subject: 'https://example.com',
					fetch: (async () => new Response(null, { status })) as unknown as typeof fetch
				}
			);
		expect((await answer(410)).gone).toBe(true);
		expect((await answer(404)).gone).toBe(true);
		expect(await answer(500)).toMatchObject({ ok: false, gone: false });
		expect(await answer(429)).toMatchObject({ ok: false, gone: false });
	});

	it('never calls an endpoint that isn’t a push service', async () => {
		let called = false;
		const sent = await sendPush(
			sub('https://example.com/steal'),
			{ title: 'Hi' },
			{
				keys,
				subject: 'https://example.com',
				fetch: (async () => {
					called = true;
					return new Response(null, { status: 201 });
				}) as unknown as typeof fetch
			}
		);
		expect(called).toBe(false);
		expect(sent.gone).toBe(true);
	});
});

describe('what the consumer and the site agree on', () => {
	it('names the same proof audience and method, and the same limits', () => {
		expect(names.PUSH_AUDIENCE).toBe(site.PUSH_AUDIENCE);
		expect(names.REGISTER_METHOD).toBe(site.REGISTER_METHOD);
		expect(names.MOST_TITLE).toBe(site.MOST_TITLE);
		expect(names.MOST_BODY).toBe(site.MOST_BODY);
	});

	it('knows Apple’s push service from the rest, both sides the same', () => {
		for (const [endpoint, apple] of [
			['https://web.push.apple.com/QHx', true],
			['https://api-2.push.apple.com/QHx', true],
			['https://fcm.googleapis.com/fcm/send/x', false],
			['https://push.apple.com.example.com/x', false],
			['https://example.com/https://web.push.apple.com/', false]
		] as const) {
			expect(names.atApple(endpoint), endpoint).toBe(apple);
			expect(site.atApple(endpoint), endpoint).toBe(apple);
		}
		expect(site.atApple(null)).toBe(false);
	});

	it('imports nothing from outside consumer/, which the droplet would not restart for', () => {
		for (const file of ['clock.ts', 'messages.ts', 'names.ts', 'proof.ts', 'webpush.ts']) {
			const text = readFileSync(`consumer/lib/push/${file}`, 'utf8');
			expect(text, file).not.toMatch(/from '(\.\.\/){3}src\//);
		}
	});
});

describe('which endpoints are push services', () => {
	const samples: [string, boolean][] = [
		['https://fcm.googleapis.com/fcm/send/abc', true],
		['https://updates.push.services.mozilla.com/wpush/v2/abc', true],
		['https://web.push.apple.com/QGuQy', true],
		['https://api.push.apple.com/3/device/x', true],
		['https://wns2-par02p.notify.windows.com/w/?token=x', true],
		['http://fcm.googleapis.com/fcm/send/abc', false],
		['https://fcm.googleapis.com.evil.example/x', false],
		['https://evil.example/fcm.googleapis.com/', false],
		['https://fcm.googleapis.com:8443/x', false],
		['https://user@fcm.googleapis.com/x', false],
		['https://localhost/x', false]
	];

	it('are the same few in the site, the sender and the database', () => {
		const sql = readFileSync('consumer/sql/004_push.sql', 'utf8');
		const pattern = /p_endpoint ~ '([^']+)'/.exec(sql)![1];
		const inDatabase = new RegExp(pattern);
		expect(names.PUSH_HOSTS.map(String)).toEqual(site.PUSH_HOSTS.map(String));
		for (const [endpoint, ok] of samples) {
			expect(names.isPushEndpoint(endpoint), endpoint).toBe(ok);
			expect(site.isPushEndpoint(endpoint), endpoint).toBe(ok);
			// The database's check is looser about ports and user names; the sender's own check catches those.
			if (ok) expect(inDatabase.test(endpoint), endpoint).toBe(true);
			if (!ok && !/:8443|user@/.test(endpoint))
				expect(inDatabase.test(endpoint), endpoint).toBe(false);
		}
	});
});

// ── Proofs ──

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function toBase58(bytes: Buffer): string {
	let n = BigInt(`0x${bytes.toString('hex') || '0'}`);
	let out = '';
	while (n > 0n) {
		out = B58[Number(n % 58n)] + out;
		n /= 58n;
	}
	for (const b of bytes) {
		if (b !== 0) break;
		out = `1${out}`;
	}
	return out;
}

/** An account with a signing key, as a PDS has one, and its DID document's method. */
function account(curve: 'P-256' | 'secp256k1') {
	const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: curve });
	const jwk = publicKey.export({ format: 'jwk' });
	const x = fromB64url(jwk.x as string);
	const y = fromB64url(jwk.y as string);
	const compressed = Buffer.concat([Buffer.from([y[y.length - 1] % 2 ? 3 : 2]), x]);
	const codec = curve === 'P-256' ? [0x80, 0x24] : [0xe7, 0x01];
	const multibase = `z${toBase58(Buffer.concat([Buffer.from(codec), compressed]))}`;
	return {
		did: 'did:plc:ewvi7nxzyoun6zhxrhs64oiz',
		alg: curve === 'P-256' ? 'ES256' : 'ES256K',
		method: { id: '#atproto', type: 'Multikey', publicKeyMultibase: multibase },
		token(claims: Record<string, unknown>, alg?: string) {
			const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
			const input = `${part({ typ: 'JWT', alg: alg ?? this.alg })}.${part(claims)}`;
			const sig = sign('sha256', Buffer.from(input), {
				key: privateKey,
				dsaEncoding: 'ieee-p1363'
			});
			return `${input}.${sig.toString('base64url')}`;
		}
	};
}

describe('checking a proof that a device is someone’s', () => {
	const now = Date.UTC(2026, 11, 21, 12);
	const s = now / 1000;
	const good = { aud: names.PUSH_AUDIENCE, lxm: names.REGISTER_METHOD, iat: s, exp: s + 600 };
	const options = (a: ReturnType<typeof account>) => ({
		audience: names.PUSH_AUDIENCE,
		method: names.REGISTER_METHOD,
		now,
		keyOf: async () => methodKey(a.method)
	});

	for (const curve of ['secp256k1', 'P-256'] as const) {
		it(`takes one signed with the account’s ${curve} key`, async () => {
			const a = account(curve);
			expect(await checkProof(a.token({ iss: a.did, ...good }), options(a))).toEqual({
				did: a.did
			});
		});
	}

	it('refuses one for another service, another method, run out, or lasting too long', async () => {
		const a = account('secp256k1');
		const check = (claims: object) =>
			checkProof(a.token({ iss: a.did, ...good, ...claims }), options(a));
		expect(await check({ aud: 'did:web:api.bsky.app#bsky_appview' })).toEqual({
			refused: expect.stringMatching(/another service/)
		});
		expect(await check({ lxm: 'com.atproto.repo.createRecord' })).toEqual({
			refused: expect.stringMatching(/something else/)
		});
		expect(await check({ exp: s - 120 })).toEqual({ refused: expect.stringMatching(/ran out/) });
		expect(await check({ exp: s + 3 * 60 * 60 })).toEqual({
			refused: expect.stringMatching(/longer/)
		});
		expect(await check({ iss: 'not a did' })).toEqual({ refused: expect.stringMatching(/whose/) });
	});

	it('refuses one signed by another key, or claiming another kind of key', async () => {
		const a = account('secp256k1');
		const b = account('secp256k1');
		expect(await checkProof(b.token({ iss: a.did, ...good }), options(a))).toEqual({
			refused: expect.stringMatching(/doesn’t match/)
		});
		expect(await checkProof(a.token({ iss: a.did, ...good }, 'ES256'), options(a))).toEqual({
			refused: expect.stringMatching(/another kind/)
		});
		expect(await checkProof('a.b', options(a))).toEqual({ refused: expect.any(String) });
	});

	it('finds the signing key in the account’s DID document', async () => {
		const a = account('P-256');
		const doc = { id: a.did, verificationMethod: [{ ...a.method, id: `${a.did}#atproto` }] };
		const asked: string[] = [];
		const key = await signingKey(a.did, 'https://plc.example', async (url) => {
			asked.push(url);
			return { status: 200, body: doc, headers: new Headers() };
		});
		expect(asked).toEqual([`https://plc.example/${a.did}`]);
		expect(key?.curve.alg).toBe('ES256');
		// A document that couldn't be asked for says nothing about the key.
		for (const status of [0, 429, 503]) {
			const get = async () => ({ status, body: null, headers: new Headers() });
			await expect(signingKey(a.did, 'https://plc.example', get)).rejects.toThrow(String(status));
		}
		const gone = async () => ({ status: 404, body: null, headers: new Headers() });
		expect(await signingKey(a.did, 'https://plc.example', gone)).toBeNull();
		// A document for another DID is not taken.
		expect(
			await signingKey(a.did, 'https://plc.example', async () => ({
				status: 200,
				body: { ...doc, id: 'did:plc:other' },
				headers: new Headers()
			}))
		).toBeNull();
	});

	it('takes no key longer than either curve has', () => {
		expect(methodKey({ type: 'Multikey', publicKeyMultibase: `z${'2'.repeat(101)}` })).toBeNull();
	});

	it('reads base58 as it is written', () => {
		expect(base58('1112')).toEqual(Buffer.from([0, 0, 0, 1]));
		expect(base58('0OIl')).toBeNull();
	});
});

// ── What a push says ──

describe('what a push says', () => {
	const now = Date.UTC(2026, 11, 21, 12);
	const did = 'did:plc:gq4fo3u6tqzzdkjlwzpb23tj';
	const record = (rkey: string, value: object) => ({
		uri: `at://${did}/net.simcluster.announcement/${rkey}`,
		value: { $type: 'net.simcluster.announcement', ...value }
	});

	it('sends announcements from the last few hours that haven’t run out', () => {
		const fresh = freshAnnouncements(
			did,
			{
				records: [
					record('a', {
						text: 'Game night at 8',
						link: '/arcade',
						createdAt: new Date(now - 60_000).toISOString()
					}),
					record('b', {
						text: 'Old news',
						createdAt: new Date(now - 7 * 60 * 60_000).toISOString()
					}),
					record('c', {
						text: 'Over',
						until: new Date(now - 1).toISOString(),
						createdAt: new Date(now - 60_000).toISOString()
					}),
					record('d', { text: '   ', createdAt: new Date(now).toISOString() }),
					record('e', {
						text: 'Elsewhere',
						link: 'https://example.com',
						createdAt: new Date(now + 60_000).toISOString()
					}),
					{
						uri: `at://did:plc:someoneelse/net.simcluster.announcement/f`,
						value: { text: 'Not theirs', createdAt: new Date(now).toISOString() }
					}
				]
			},
			now
		);
		expect(fresh.map((a) => [a.rkey, a.link, a.at])).toEqual([
			['a', '/arcade', now - 60_000],
			['e', null, now]
		]);
		// The consumer writes the site's name out, so this holds it to the site's own.
		expect(announcementMessage(fresh[0])).toEqual({
			title: SITE_NAME,
			body: 'Game night at 8',
			url: '/arcade',
			tag: 'announcement:a',
			at: now - 60_000
		});
		expect(announcementMessage(fresh[1]).url).toBe('/notifications');
	});

	const row = (over: Partial<EventRow>): EventRow => ({
		id: 1,
		at: new Date(now).toISOString(),
		actor: 'did:plc:ada',
		handle: 'ada.bsky.social',
		kind: 'reply',
		collection: 'app.bsky.feed.post',
		rkey: '3kabc',
		subject: 'did:plc:me',
		quoted: null,
		mentions: [],
		told: 'did:plc:me',
		...over
	});

	it('says who did what, a reply before a quote before a mention', () => {
		expect(reasonFor(row({}))).toBe('reply');
		expect(reasonFor(row({ kind: 'reply', subject: 'did:plc:bo', quoted: 'did:plc:me' }))).toBe(
			'quote'
		);
		expect(reasonFor(row({ kind: 'post', subject: null, mentions: ['did:plc:me'] }))).toBe(
			'mention'
		);
		expect(reasonFor(row({ kind: 'reply', subject: 'did:plc:me', mentions: ['did:plc:me'] }))).toBe(
			'reply'
		);
		expect(reasonFor(row({ kind: 'follow', collection: 'app.bsky.graph.follow' }))).toBe('follow');
		expect(reasonFor(row({ kind: 'reply', subject: 'did:plc:bo' }))).toBeNull();
	});

	it('opens the post in the Feed, or Notifications for a follow', () => {
		expect(eventMessage(row({}), 'lol same')).toEqual({
			title: '@ada.bsky.social replied to you',
			body: 'lol same',
			url: '/feed?post=did:plc:ada/3kabc',
			tag: 'bluesky:did:plc:ada/3kabc',
			at: now
		});
		const follow = eventMessage(
			row({ kind: 'follow', collection: 'app.bsky.graph.follow', handle: null })
		);
		expect(follow).toMatchObject({
			title: 'Someone in the cluster followed you',
			url: '/notifications'
		});
		expect(follow?.body).toBeUndefined();
	});

	it('keeps words short and plain', () => {
		expect(clip('a\u0007b \n\n c', 100)).toBe('ab c');
		expect(clip('🎉'.repeat(10), 5)).toBe('🎉🎉🎉🎉…');
	});
});

// ── Settings ──

describe('what a push from the rooms says', () => {
	const row = {
		ref: 'did:plc:ada/3lbcdefghij2a',
		to: 'did:plc:bo',
		why: 'mention',
		room: 'chat',
		path: '/chat'
	};

	it('says who and where, never the words, and opens the place', () => {
		expect(relayMessage(row, 'ada.example.com', 5)).toEqual({
			title: '@ada.example.com mentioned you in the chat',
			url: '/chat',
			tag: 'rooms:chat',
			at: 5
		});
		expect(relayMessage({ ...row, why: 'call' }, 'ada.example.com')!.title).toBe(
			'@ada.example.com called you to the chat'
		);
		const reply = relayMessage(
			{ ...row, why: 'reply', room: 'forum', path: '/forum?thread=x#r-y' },
			null
		)!;
		expect(reply.title).toBe('Someone in the group replied to you in the forum');
		expect(reply.tag).toBe('rooms:did:plc:ada/3lbcdefghij2a');
		// A reply to a line, in any room's channel, opens on the line.
		const line = relayMessage(
			{ ...row, why: 'reply', path: '/chat?channel=forum#line-did_plc_ada~3lbcdefghij2a' },
			'ada.example.com'
		)!;
		expect(line.title).toBe('@ada.example.com replied to you in the chat');
		expect(line.url).toBe('/chat?channel=forum#line-did_plc_ada~3lbcdefghij2a');
		expect(relayMessage({ ...row, why: 'comment', room: 'polls' }, 'a.b')!.title).toBe(
			'@a.b commented on your poll'
		);
		expect(relayMessage({ ...row, why: 'thread-reply', room: 'forum' }, 'a.b')!.title).toBe(
			'@a.b replied to your thread'
		);
		expect(relayMessage({ ...row, why: 'mention', room: 'polls' }, 'a.b')!.title).toBe(
			'@a.b mentioned you in a poll'
		);
		const answered = { ...row, why: 'answer-reply', room: 'icebreakers', path: '/icebreakers?q=x' };
		expect(relayMessage(answered, 'a.b')!.title).toBe('@a.b replied to your answer');
	});

	it('says that something was reported and where, never who by, and opens the back room', () => {
		const report = { ...row, why: 'report', room: 'photos', path: '/backroom' };
		expect(relayMessage(report, 'ada.example.com', 5)).toEqual({
			title: 'Something was reported on Grain',
			url: '/backroom',
			tag: 'reports',
			at: 5
		});
		for (const room of names.REPORT_ROOMS) {
			const { title, url } = relayMessage({ ...report, room, path: '/chat#line-x' }, 'ada.b')!;
			expect(title).toMatch(/^Something was reported (in|on) /);
			expect(title).not.toContain('ada');
			expect(url).toBe('/backroom');
		}
		expect(relayMessage({ ...report, room: 'attic' }, 'a.b')).toBeNull();
	});

	it('says which rooms have something new, and opens the one or Home', () => {
		expect(newsPush(['polls'], {}, 5)).toEqual({
			title: 'New in the polls',
			url: '/polls',
			tag: 'rooms:news',
			at: 5
		});
		const several = newsPush(['rainshare', 'chat', 'photos'])!;
		expect(several.title).toBe('New in the chat, Grain and Rainshare');
		expect(several.url).toBe('/');
		expect(newsPush([])).toBeNull();
		expect(newsPush(['attic', null])).toBeNull();
		// A room is opened at its own address, but for Create, which was the Whiteboard: its news is
		// the board's, and the address it had goes on to the board's page (`was` in src/lib/rooms.ts).
		// Grain, which was Photos, is opened at the address it has.
		for (const room of names.NEWS_ROOMS) {
			const there = roomById(room);
			expect(room === 'whiteboard' ? there?.was : there?.path).toBe(newsPush([room])!.url);
		}
	});
	it('says how much is new, and what, when it was said', () => {
		const words = (room: string, about: unknown) => newIn([room], about);
		expect(words('chat', { 'chat:chat': 6 })).toEqual([
			{ words: '6 new messages in the chat', path: '/chat' }
		]);
		expect(words('chat', { 'chat:chat': 1, 'chat:polls': 2 })).toEqual([
			{ words: '1 new message in the chat and 2 in the Polls chat', path: '/chat' }
		]);
		expect(words('chat', { 'chat:redthat': 1 })).toEqual([
			{ words: '1 new message in the redth.at chat', path: '/chat?channel=redthat' }
		]);
		// Its own channel first, then the busiest, and no more than three places.
		const busy = { 'chat:map': 1, 'chat:polls': 9, 'chat:chat': 2, 'chat:arcade': 4 };
		expect(words('chat', busy)[0].words).toBe(
			'2 new messages in the chat, 9 in the Polls chat and 5 in 2 other channels'
		);
		expect(words('polls', { 'polls:poll': 1, 'polls:comment': 3 })[0].words).toBe(
			'1 new poll and 3 new comments on polls'
		);
		expect(words('icebreakers', { 'icebreakers:answer': 2 })[0].words).toBe(
			'2 new answers in Icebreakers'
		);
		expect(words('photos', { 'photos:album': 1 })[0].words).toBe('1 new album on Grain');
		expect(words('rainshare', { 'rainshare:ask': 1 })[0].words).toBe('1 new ask on Rainshare');
	});
	it('gives no number for drawings and scores, which come in runs', () => {
		expect(newIn(['arcade'], { 'arcade:score': 14 })[0].words).toBe('New scores in the arcade');
		expect(newIn(['whiteboard'], { 'whiteboard:drawing': 30, 'whiteboard:note': 1 })[0].words).toBe(
			'1 new note and new drawings on the whiteboard'
		);
	});
	it('says only that there is something new where that is all it knows', () => {
		const about = { 'chat:chat': 2, 'photos:album': 1, 'polls:poll': 'many', 'polls:spam': 3 };
		expect(newIn(['chat', 'polls', 'arcade'], about).map((it) => it.words)).toEqual([
			'2 new messages in the chat',
			'New in the polls and the arcade'
		]);
		for (const n of [0, -1, 1.5, NaN, '3', null])
			expect(newIn(['chat'], { 'chat:chat': n })[0].words, String(n)).toBe('New in the chat');
		expect(newIn(['chat'], null)[0].words).toBe('New in the chat');
		expect(newIn(['chat'], { 'chat:attic': 3 })[0].words).toBe('New in the chat');
	});
	it('names the rooms and lists what is new when a push has several', () => {
		expect(newsPush(['polls', 'chat'], { 'chat:chat': 6, 'polls:comment': 1 }, 5)).toEqual({
			title: 'New in the chat and the polls',
			body: '6 new messages in the chat. 1 new comment on a poll.',
			url: '/',
			tag: 'rooms:news',
			at: 5
		});
		expect(newsPush(['chat'], { 'chat:polls': 1 }, 5)).toEqual({
			title: '1 new message in the Polls chat',
			url: '/chat?channel=polls',
			tag: 'rooms:news',
			at: 5
		});
	});
	it('says what a digest has in it, or nothing', () => {
		const missed = { every: 'week', rooms: ['chat', 'photos'], about: { replies: 1, mentions: 3 } };
		expect(digestPush(missed, 5)).toEqual({
			title: 'Your weekly digest',
			body: '3 mentions of you. 1 reply to you. New in the chat and Grain.',
			url: '/',
			tag: 'digest',
			at: 5
		});
		expect(digestPush({ every: 'day', rooms: ['chat'] })!.title).toBe('Your daily digest');
		const counted = { replies: 1, 'chat:chat': 40, 'photos:album': 2 };
		expect(digestPush({ every: 'day', rooms: ['chat', 'photos'], about: counted })!.body).toBe(
			'1 reply to you. 40 new messages in the chat. 2 new albums on Grain.'
		);
		expect(
			digestPush({ every: 'day', rooms: [], about: { replies: 0, comments: 1.5 } })
		).toBeNull();
	});

	it('sends nothing the site doesn’t, and no way off the site', () => {
		expect(relayMessage({ ...row, why: 'liked' }, 'a.b')).toBeNull();
		expect(relayMessage({ ...row, room: 'arcade' }, 'a.b')).toBeNull();
		expect(relayMessage({ ...row, path: '//evil.example' }, 'a.b')).toBeNull();
		expect(relayMessage({ ...row, path: 'https://evil.example' }, 'a.b')).toBeNull();
		expect(relayMessage({ ...row, path: '/\\evil.example' }, 'a.b')).toBeNull();
		for (const path of ['/a//b', '/chat/\\x'])
			expect(relayMessage({ ...row, path }, 'a.b'), path).toBeNull();
		// After the ? or the # they are only part of the link.
		const path = '/chat?channel=a//b#line-c\\d';
		expect(relayMessage({ ...row, path }, 'a.b')!.url).toBe(path);
	});

	it('names the same reasons and rooms as the site', () => {
		expect([...names.RELAY_REASONS]).toEqual([...site.RELAY_REASONS]);
		expect([...names.RELAY_ROOMS]).toEqual([...site.RELAY_ROOMS]);
		expect([...names.REPORT_ROOMS]).toEqual([...site.REPORT_ROOMS]);
		expect(names.RELAY_METHOD).toBe(site.RELAY_METHOD);
		expect([...names.NEWS_ROOMS]).toEqual([...site.NEWS_ROOMS]);
		expect(names.NEWS_THINGS).toEqual(site.NEWS_THINGS);
		expect(Object.keys(names.CHANNELS)).toEqual([...CHANNELS]);
		for (const channel of CHANNELS) expect(inChannel(channel)).toBe(channelName(channel));
	});

	it('has the database count everything the site says is new, and has words for each', () => {
		const sql = readFileSync('consumer/sql/014_pairwise_room.sql', 'utf8');
		const list = /function simcluster\.news_whats.*?array\[(.*?)\]/s.exec(sql)![1];
		const counted = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
		expect(counted).toEqual([
			...CHANNELS.map((channel) => `chat:${channel}`),
			...Object.entries(site.NEWS_THINGS).flatMap(([room, things]) =>
				things.map((what) => `${room}:${what}`)
			)
		]);
		for (const what of counted) {
			const [{ words }] = newIn([what.split(':')[0]], { [what]: 2 });
			expect(words, what).toMatch(/^(2 new|New) \w+( (in|on) .+)?$/);
		}
	});

	it('takes the same kinds as the site and the database, and has each reason in the same one', () => {
		const sql = readFileSync('consumer/sql/008_reports.sql', 'utf8');
		const list = /function simcluster\.notice_kinds.*?array\[(.*?)\]/s.exec(sql)![1];
		expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...names.NOTICE_KINDS]);
		expect([...names.NOTICE_KINDS]).toEqual([...site.NOTICE_KINDS]);
		const about = new Map<string, string>();
		for (const [, whys, kind] of sql.matchAll(/when p_why (?:in|=) (.+) then '(\w+)'/g))
			for (const [, why] of whys.matchAll(/'([^']+)'/g)) about.set(why, kind);
		expect([...about.keys()].sort()).toEqual([...names.RELAY_REASONS].sort());
		for (const [why, its] of about) {
			for (const kind of names.NOTICE_KINDS) {
				const asked = kind === its || (kind === 'rooms' && why !== 'report');
				expect(names.wanted([kind], why), `${kind} ${why}`).toBe(asked);
				expect(site.wanted([kind], why as site.RelayReason), `${kind} ${why}`).toBe(asked);
			}
		}
		// The database takes a report from the rooms the site sends it for, and no others.
		const rooms = /'report'\s+and \(i ->> 'room'\) in \((.*?)\)/s.exec(sql)![1];
		expect([...rooms.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...names.REPORT_ROOMS]);
	});
});

describe('the form Apple’s devices show by themselves', () => {
	it('has a title and a whole address, which is all it needs, and nothing that wakes the browser', () => {
		const push = relayMessage(
			{ ref: 'a/b', to: 'did:plc:bo', why: 'mention', room: 'chat', path: '/chat#line-a~b' },
			'ada.example.com'
		)!;
		const { web_push, notification, ...rest } = declared(push);
		expect(web_push).toBe(8030);
		expect(rest).toEqual({});
		expect(notification.title).toBe('@ada.example.com mentioned you in the chat');
		expect(new URL(notification.navigate).href).toBe('https://simcluster.net/chat#line-a~b');
		expect(notification).not.toHaveProperty('data');
		expect(declared({ title: 'Hi' }).notification.navigate).toBe(
			'https://simcluster.net/notifications'
		);
	});
});

describe('a writer’s handle', () => {
	const did = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
	const doc = { id: did, alsoKnownAs: ['at://Ada.Example.com'] };
	const get = async () => ({ status: 200, body: doc, headers: new Headers() });

	it('is taken when DNS names the DID back', async () => {
		const txt = async (name: string) =>
			name === '_atproto.ada.example.com' ? [[`did=${did}`]] : [];
		expect(
			await verifiedHandle(did, 'https://plc.example', { get, txt, text: async () => null })
		).toBe('ada.example.com');
	});

	it('is taken when the handle’s own site names it back, when DNS has nothing', async () => {
		const txt = async () => {
			throw new Error('ENODATA');
		};
		const text = async (url: string) =>
			url === 'https://ada.example.com/.well-known/atproto-did' ? `${did}\n` : null;
		expect(await verifiedHandle(did, 'https://plc.example', { get, txt, text })).toBe(
			'ada.example.com'
		);
	});

	it('is not taken when the handle names someone else, or nothing', async () => {
		const txt = async () => [['did=did:plc:someoneelse']];
		expect(
			await verifiedHandle(did, 'https://plc.example', { get, txt, text: async () => did })
		).toBeNull();
		const none = async () => [];
		expect(
			await verifiedHandle(did, 'https://plc.example', { get, txt: none, text: async () => null })
		).toBeNull();
	});

	it('is not asked for over HTTPS when its DNS doesn’t answer', async () => {
		const silent = Object.assign(new Error('silent'), { code: 'ETIMEOUT' });
		const asked = (['resolveTxt', 'resolve4', 'resolve6'] as const).map((kind) =>
			vi.spyOn(Resolver.prototype, kind).mockRejectedValue(silent)
		);
		const fetched = vi.fn(async () => new Response(did));
		vi.stubGlobal('fetch', fetched);
		try {
			expect(await handleNames('ada.example.com', did)).toBe(false);
			expect(asked.map((spy) => spy.mock.calls.length)).toEqual([1, 1, 1]);
			expect(fetched).not.toHaveBeenCalled();
		} finally {
			vi.restoreAllMocks();
			vi.unstubAllGlobals();
		}
	});

	it('is only ever the name of a public host', () => {
		expect(claimedHandle({ alsoKnownAs: ['at://192.168.1.1'] })).toBeNull();
		expect(claimedHandle({ alsoKnownAs: ['at://printer.local'] })).toBeNull();
		expect(claimedHandle(doc)).toBe('ada.example.com');
	});
});

describe('the sender’s settings', () => {
	const base = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' };

	it('has the site’s announcers', () => {
		expect(DEFAULT_ANNOUNCERS).toEqual([...ANNOUNCERS]);
		expect(readConfig(base).announcers).toEqual([...ANNOUNCERS]);
	});

	it('takes both VAPID keys or neither, and only a pair that fits', () => {
		const keys = makeVapidKeys();
		expect(readConfig(base).vapid).toBeNull();
		expect(
			readConfig({ ...base, VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey })
				.vapid
		).toEqual(keys);
		expect(() => readConfig({ ...base, VAPID_PUBLIC_KEY: keys.publicKey })).toThrow(/both/);
		expect(() =>
			readConfig({
				...base,
				VAPID_PUBLIC_KEY: makeVapidKeys().publicKey,
				VAPID_PRIVATE_KEY: keys.privateKey
			})
		).toThrow(/public half/);
	});
});

// ── The clock ──

/** A stand-in for Supabase: a few rows, and the functions the clock calls. */
function fakeStore(options: { missing?: boolean } = {}) {
	const calls: { fn: string; args: Record<string, unknown> }[] = [];
	const selects: string[] = [];
	const claimed = new Set<string>();
	const store = {
		subs: [] as {
			endpoint: string;
			p256dh: string;
			auth: string;
			did?: string;
			kinds?: string[];
			proof?: string;
			updated_at?: string;
		}[],
		/** What room_news_take gives, once. */
		news: [] as { did: string; every: string; rooms: string[]; about?: unknown }[],
		withoutNews: false,
		events: [] as EventRow[],
		relays: [] as { id: number; proof: string; items: unknown; at: string }[],
		accounts: [] as { did: string; handle: string | null }[],
		calls,
		selects,
		async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
			if (options.missing) throw new StoreError('not found', 404);
			calls.push({ fn, args });
			if (fn === 'push_claim') {
				const keys = (args.p_keys as string[]).filter((k) => !claimed.has(k));
				for (const k of keys) claimed.add(k);
				return keys as T;
			}
			if (fn === 'push_events') return store.events.splice(0) as T;
			if (fn === 'push_checked') return (args.p_results as unknown[]).length as T;
			if (fn === 'room_news_take') {
				if (store.withoutNews) throw new StoreError('not found', 404);
				return store.news.splice(0) as T;
			}
			if (fn === 'push_relays_take') return store.relays.splice(0) as T;
			if (fn === 'push_relay_claim') {
				// As the database does for these tests: the writer's own writes, never to themselves, once.
				const sender = args.p_sender as string;
				return (args.p_items as { ref: string; to: string }[]).filter((i) => {
					const key = `relay:${i.ref}:${i.to}`;
					if (!i.ref?.startsWith(`${sender}/`) || i.to === sender || claimed.has(key)) return false;
					claimed.add(key);
					return true;
				}) as T;
			}
			return null as T;
		},
		async select<T>(path: string): Promise<T[]> {
			if (options.missing) throw new StoreError('not found', 404);
			selects.push(path);
			if (path.includes('proof=not.is.null')) return store.subs.filter((s) => s.proof) as T[];
			if (path.startsWith('accounts?')) {
				return store.accounts.filter((a) => path.includes(encodeURIComponent(a.did))) as T[];
			}
			return [] as T[];
		},
		async selectAll<T>(path: string): Promise<T[]> {
			selects.push(path);
			if (path.includes('kinds=cs.{announcements}')) return store.subs as T[];
			if (path.includes('kinds=cs.{bluesky}')) return store.subs.filter((s) => s.did) as T[];
			if (path.includes('did,kinds&did=in.')) {
				return store.subs
					.filter((s) => s.did && path.includes(`"${s.did}"`))
					.map((s) => ({ kinds: ['rooms'], ...s })) as T[];
			}
			return [] as T[];
		}
	};
	return store;
}

describe('the push clock', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const now = Date.UTC(2026, 11, 21, 12);
	const browser = createECDH('prime256v1');
	browser.generateKeys();
	const p256dh = browser.getPublicKey().toString('base64url');
	const did = 'did:plc:gq4fo3u6tqzzdkjlwzpb23tj';
	const posted: string[] = [];
	const pushFetch = (async (url: string) => {
		posted.push(url);
		return new Response(null, { status: url.includes('gone') ? 410 : 201 });
	}) as unknown as typeof fetch;
	const get = async (url: string) => {
		if (url.startsWith('https://plc.example/')) {
			return {
				status: 200,
				body: {
					id: did,
					service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.example.com' }]
				},
				headers: new Headers()
			};
		}
		if (url.includes('listRecords')) {
			return {
				status: 200,
				body: {
					records: [
						{
							uri: `at://${did}/net.simcluster.announcement/3new`,
							value: { text: 'Hello all', createdAt: new Date(now - 1000).toISOString() }
						}
					]
				},
				headers: new Headers()
			};
		}
		if (url.includes('getPosts')) {
			return {
				status: 200,
				body: {
					posts: [
						{ uri: 'at://did:plc:ada/app.bsky.feed.post/3kabc', record: { text: 'lol same' } }
					]
				},
				headers: new Headers()
			};
		}
		return { status: 404, body: null, headers: new Headers() };
	};
	const clockFor = (store: ReturnType<typeof fakeStore>, vapid = makeVapidKeys()) =>
		new PushClock(store, quiet, {
			vapid,
			subject: 'https://example.com',
			announcers: [did],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: pushFetch
		});

	it('sends a new announcement once, to every device that wants them, and drops the gone', async () => {
		const store = fakeStore();
		store.subs = [
			{ endpoint: 'https://web.push.apple.com/one', p256dh, auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
			{
				endpoint: 'https://fcm.googleapis.com/fcm/send/gone',
				p256dh,
				auth: 'BTBZMqHH6r4Tts7J_aSIgg'
			}
		];
		posted.length = 0;
		const clock = clockFor(store);
		expect(await clock.announcements(now)).toBe(1);
		expect(posted).toHaveLength(2);
		const results = store.calls.find((c) => c.fn === 'push_results')!.args.p_results;
		expect(results).toEqual([
			{ endpoint: 'https://web.push.apple.com/one', ok: true, gone: false },
			{ endpoint: 'https://fcm.googleapis.com/fcm/send/gone', ok: false, gone: true }
		]);
		posted.length = 0;
		expect(await clock.announcements(now + 60_000)).toBe(0);
		expect(posted).toHaveLength(0);
	});

	it('hands each new announcement on once, for Bluesky messages, and sends it whatever becomes of that', async () => {
		const store = fakeStore();
		store.subs = [
			{ endpoint: 'https://web.push.apple.com/one', p256dh, auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
		];
		const announced = vi.fn(async () => {
			throw new Error('down');
		});
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [did],
			announced,
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: pushFetch
		});
		expect(await clock.announcements(now)).toBe(1);
		await clock.announcements(now + 60_000);
		expect(announced).toHaveBeenCalledOnce();
		expect(announced).toHaveBeenCalledWith([expect.objectContaining({ text: 'Hello all' })]);
	});

	it('writes to Apple’s devices in the form they show by themselves, and to the rest as before', async () => {
		const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
		const store = fakeStore();
		store.subs = [
			{ endpoint: 'https://web.push.apple.com/one', p256dh, auth },
			{ endpoint: 'https://fcm.googleapis.com/fcm/send/two', p256dh, auth }
		];
		const said = new Map<string, unknown>();
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [did],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: (async (url: string, init: RequestInit) => {
				said.set(
					url,
					JSON.parse(
						open(init.body as unknown as Buffer, browser, fromB64url(auth))
							.subarray(0, -1)
							.toString()
					)
				);
				return new Response(null, { status: 201 });
			}) as unknown as typeof fetch
		});
		expect(await clock.announcements(now)).toBe(2);
		expect(said.get('https://web.push.apple.com/one')).toEqual({
			web_push: 8030,
			notification: {
				title: 'simcluster.net',
				body: 'Hello all',
				navigate: 'https://simcluster.net/notifications',
				tag: 'announcement:3new'
			}
		});
		expect(said.get('https://fcm.googleapis.com/fcm/send/two')).toMatchObject({
			title: 'simcluster.net',
			url: '/notifications'
		});
	});

	it('tries a push once more when its service was in trouble, and no more than that', async () => {
		vi.useFakeTimers({ now });
		const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
		const answers: Record<string, number[]> = {
			'https://web.push.apple.com/busy': [503, 201],
			'https://web.push.apple.com/down': [500, 500],
			'https://web.push.apple.com/gone': [410]
		};
		const store = fakeStore();
		store.subs = Object.keys(answers).map((endpoint) => ({ endpoint, p256dh, auth }));
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [did],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: (async (url: string) =>
				new Response(null, { status: answers[url].shift() })) as unknown as typeof fetch
		});
		const sending = clock.announcements(now);
		await vi.advanceTimersByTimeAsync(SEND_AGAIN_MS);
		expect(await sending).toBe(1);
		expect(Object.values(answers).flat()).toEqual([]);
		expect(store.calls.find((c) => c.fn === 'push_results')!.args.p_results).toEqual([
			{ endpoint: 'https://web.push.apple.com/busy', ok: true, gone: false },
			{ endpoint: 'https://web.push.apple.com/down', ok: false, gone: false },
			{ endpoint: 'https://web.push.apple.com/gone', ok: false, gone: true }
		]);
	});

	it('sends a Bluesky reply only to the devices of the person it is about, with the post’s words', async () => {
		const store = fakeStore();
		store.subs = [
			{
				endpoint: 'https://web.push.apple.com/mine',
				p256dh,
				auth: 'BTBZMqHH6r4Tts7J_aSIgg',
				did: 'did:plc:me'
			},
			{
				endpoint: 'https://web.push.apple.com/theirs',
				p256dh,
				auth: 'BTBZMqHH6r4Tts7J_aSIgg',
				did: 'did:plc:bo'
			}
		];
		store.events = [
			{
				id: 7,
				at: new Date(now).toISOString(),
				actor: 'did:plc:ada',
				handle: 'ada.bsky.social',
				kind: 'reply',
				collection: 'app.bsky.feed.post',
				rkey: '3kabc',
				subject: 'did:plc:me',
				quoted: null,
				mentions: [],
				told: 'did:plc:me'
			}
		];
		posted.length = 0;
		expect(await clockFor(store).events(now)).toBe(1);
		expect(posted).toEqual(['https://web.push.apple.com/mine']);
		expect(store.selects.some((p) => p.includes('did=in.("did:plc:me")'))).toBe(true);
	});

	it('checks waiting proofs and hands the results to the database', async () => {
		const store = fakeStore();
		store.subs = [
			{ endpoint: 'https://web.push.apple.com/one', p256dh, auth: 'x', proof: 'a.b.c' }
		];
		expect(await clockFor(store).proofs(now)).toBe(1);
		const checked = store.calls.find((c) => c.fn === 'push_checked')!.args.p_results as {
			refused?: string;
		}[];
		expect(checked[0]).toMatchObject({
			endpoint: 'https://web.push.apple.com/one',
			proof: 'a.b.c'
		});
		expect(checked[0].refused).toEqual(expect.any(String));
	});

	it('tells the people a relay names, once its proof holds, and nobody when it doesn’t', async () => {
		const writer = account('P-256');
		const store = fakeStore();
		store.subs = [
			{
				endpoint: 'https://web.push.apple.com/bo',
				p256dh,
				auth: 'BTBZMqHH6r4Tts7J_aSIgg',
				did: 'did:plc:bo'
			},
			{
				endpoint: 'https://web.push.apple.com/cy',
				p256dh,
				auth: 'BTBZMqHH6r4Tts7J_aSIgg',
				did: 'did:plc:cy'
			}
		];
		store.accounts = [{ did: writer.did, handle: 'ada.example.com' }];
		const s = now / 1000;
		const token = writer.token({
			iss: writer.did,
			aud: names.PUSH_AUDIENCE,
			lxm: names.RELAY_METHOD,
			iat: s,
			exp: s + 600
		});
		const item = (to: string, rkey = '3lbcdefghij2a') => ({
			ref: `${writer.did}/${rkey}`,
			to,
			why: 'mention',
			room: 'chat',
			path: '/chat'
		});
		const at = new Date(now - 2000).toISOString();
		store.relays = [
			{ id: 1, proof: token, items: [item('did:plc:bo'), item(writer.did)], at },
			// The same write again, from a second tab: nobody twice.
			{ id: 2, proof: token, items: [item('did:plc:bo')], at },
			// A register proof is not a relay proof.
			{
				id: 3,
				proof: writer.token({
					iss: writer.did,
					aud: names.PUSH_AUDIENCE,
					lxm: names.REGISTER_METHOD,
					iat: s,
					exp: s + 600
				}),
				items: [item('did:plc:cy', '3lbcdefghij2b')],
				at
			},
			// Too old to be news.
			{
				id: 4,
				proof: token,
				items: [item('did:plc:cy', '3lbcdefghij2c')],
				at: new Date(now - 11 * 60_000).toISOString()
			}
		];
		posted.length = 0;
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: pushFetch,
			proof: { keyOf: async () => methodKey(writer.method) }
		});
		expect(await clock.relays(now)).toBe(1);
		expect(posted).toEqual(['https://web.push.apple.com/bo']);
		const claims = store.calls.filter((c) => c.fn === 'push_relay_claim');
		expect(claims).toHaveLength(2);
		expect(claims.every((c) => c.args.p_sender === writer.did)).toBe(true);
	});

	/** Devices, each named for whose it is and what it wants. */
	const devices = (...list: [string, string[]][]) =>
		list.map(([name, kinds], i) => ({
			endpoint: `https://web.push.apple.com/${name}${i}`,
			p256dh,
			auth: 'BTBZMqHH6r4Tts7J_aSIgg',
			did: `did:plc:${name}`,
			kinds
		}));

	it('tells each device only of the kinds it asked for', async () => {
		const { ada, store, relay, clock } = between({});
		store.subs = devices(
			['bo', ['replies']],
			['bo', ['mentions', 'comments']],
			['bo', ['room:chat']]
		);
		store.relays = [relay(ada.did, '3lbcdefghij2a')];
		posted.length = 0;
		expect(await clock.relays(now)).toBe(1);
		expect(store.selects.at(-1)).toContain('did,kinds&did=in.("did:plc:bo")');
	});

	it('sends a digest to the devices that have one that often', async () => {
		const store = fakeStore();
		store.subs = devices(
			['bo', ['mentions', 'digest:weekly']],
			['bo', ['digest:daily']],
			['bo', ['room:chat']]
		);
		store.news = [{ did: 'did:plc:bo', every: 'week', rooms: ['chat'], about: { replies: 1 } }];
		posted.length = 0;
		expect(await clockFor(store).news(now)).toBe(1);
		expect(posted).toEqual(['https://web.push.apple.com/bo0']);
	});

	it('tells each device which of its rooms have something new', async () => {
		const store = fakeStore();
		store.subs = devices(
			['bo', ['room:chat', 'room:polls']],
			['bo', ['room:chat']],
			['cy', ['rooms']]
		);
		store.news = [
			{ did: 'did:plc:bo', every: 'hour', rooms: ['chat', 'polls'] },
			{ did: 'did:plc:cy', every: 'hour', rooms: ['chat'] }
		];
		posted.length = 0;
		expect(await clockFor(store).news(now)).toBe(2);
		expect(posted).toEqual(['https://web.push.apple.com/bo0', 'https://web.push.apple.com/bo1']);
		expect(store.calls[0]).toEqual({ fn: 'room_news_take', args: { p_via: 'push' } });
	});

	it('goes on with the rest when the schema has no 007', async () => {
		const store = fakeStore();
		store.withoutNews = true;
		store.subs = devices(['bo', ['announcements']]);
		const clock = clockFor(store);
		expect(await clock.news(now)).toBe(0);
		expect(await clock.announcements(now)).toBe(1);
	});

	it('checks a round of relays’ proofs at the same time, each once', async () => {
		const writer = account('P-256');
		const store = fakeStore();
		const s = now / 1000;
		const token = (exp: number) =>
			writer.token({
				iss: writer.did,
				aud: names.PUSH_AUDIENCE,
				lxm: names.RELAY_METHOD,
				iat: s,
				exp
			});
		const [one, two] = [token(s + 600), token(s + 601)];
		const at = new Date(now - 2000).toISOString();
		store.relays = [one, two, one].map((proof, id) => ({ id, proof, items: [], at }));
		let asked = 0;
		let both = () => {};
		const waiting = new Promise<void>((done) => (both = done));
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get,
			fetch: pushFetch,
			proof: {
				// The first is answered only once the second has been asked for.
				keyOf: async () => {
					if (++asked === 2) both();
					await waiting;
					return methodKey(writer.method);
				}
			}
		});
		await clock.relays(now);
		expect(asked).toBe(2);
		expect(store.calls.filter((c) => c.fn === 'push_relay_claim')).toHaveLength(3);
	});

	/**
	 * A clock and a store where Ada and a stranger write about Bo, with their
	 * documents and handles found as `found` says, and the titles of what is sent.
	 */
	function between(found: {
		status?: () => number;
		txt?: (name: string) => Promise<string[][]>;
		/** For a host that never answers. */
		silent?: (host: string) => boolean;
	}) {
		const ada = account('P-256');
		const stranger = 'did:web:stranger.example.com';
		const store = fakeStore();
		const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
		const endpoint = 'https://web.push.apple.com/bo';
		store.subs = [{ endpoint, p256dh, auth, did: 'did:plc:bo' }];
		store.accounts = [{ did: ada.did, handle: 'ada.example.com' }];
		const token = (iss: string, lxm: string) => {
			const s = now / 1000;
			return ada.token({ iss, aud: names.PUSH_AUDIENCE, lxm, iat: s, exp: s + 3600 });
		};
		const relay = (iss: string, rkey: string) => ({
			id: 1,
			proof: token(iss, names.RELAY_METHOD),
			items: [
				{ ref: `${iss}/${rkey}`, to: 'did:plc:bo', why: 'mention', room: 'chat', path: '/chat' }
			],
			at: new Date(now).toISOString()
		});
		const titles: string[] = [];
		let asked = 0;
		const clock = new PushClock(store, quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get: async (url) => {
				asked++;
				const status = found.status?.() ?? 200;
				const { hostname } = new URL(url);
				if (found.silent?.(hostname)) return new Promise(() => {});
				const id = hostname === 'plc.example' ? ada.did : `did:web:${hostname}`;
				const alsoKnownAs = ['at://slow.example.com'];
				const body = { id, alsoKnownAs, verificationMethod: [ada.method] };
				return { status, body: status === 200 ? body : null, headers: new Headers() };
			},
			fetch: (async (_url: string, init: RequestInit) => {
				const opened = open(init.body as Buffer, browser, fromB64url(auth));
				const message = JSON.parse(opened.subarray(0, -1).toString());
				titles.push((message.notification ?? message).title);
				return new Response(null, { status: 201 });
			}) as unknown as typeof fetch,
			handles: { txt: found.txt, text: async () => null }
		});
		return { ada, stranger, store, token, relay, titles, clock, asked: () => asked };
	}

	it('sends a relay without a handle that takes too long, and with it from then on', async () => {
		vi.useFakeTimers();
		let answer = (_: string[][]) => {};
		const txt = () => new Promise<string[][]>((done) => (answer = done));
		const { ada, stranger, store, relay, titles, clock } = between({ txt });
		store.relays = [relay(stranger, '3lbcdefghij2a'), relay(ada.did, '3lbcdefghij2b')];
		const round = clock.relays(now);
		await vi.advanceTimersByTimeAsync(ROUND_WAIT_MS);
		expect(await round).toBe(2);
		expect(titles).toEqual([
			'Someone in the group mentioned you in the chat',
			'@ada.example.com mentioned you in the chat'
		]);
		answer([[`did=${stranger}`]]);
		await vi.advanceTimersByTimeAsync(0);
		store.relays = [relay(stranger, '3lbcdefghij2c')];
		expect(await clock.relays(now + 6000)).toBe(1);
		expect(titles[2]).toBe('@slow.example.com mentioned you in the chat');
	});

	it('waits as long for several slow handles as for one', async () => {
		vi.useFakeTimers();
		const { store, relay, titles, clock } = between({ txt: () => new Promise(() => {}) });
		const strangers = Array.from({ length: 40 }, (_, i) => `did:web:s${i}.example.com`);
		store.relays = strangers.map((did) => relay(did, '3lbcdefghij2a'));
		const round = clock.relays(now);
		await vi.advanceTimersByTimeAsync(ROUND_WAIT_MS);
		expect(await round).toBe(40);
		expect(new Set(titles)).toEqual(new Set(['Someone in the group mentioned you in the chat']));
	});

	it('waits only so long for keys, and sends what it could check', async () => {
		vi.useFakeTimers();
		const { ada, store, relay, titles, clock } = between({ silent: (h) => h.startsWith('s') });
		const strangers = Array.from({ length: 40 }, (_, i) => `did:web:s${i}.example.com`);
		store.relays = [...strangers, ada.did].map((did) => relay(did, '3lbcdefghij2a'));
		const round = clock.relays(now);
		await vi.advanceTimersByTimeAsync(ROUND_WAIT_MS);
		expect(await round).toBe(1);
		expect(titles).toEqual(['@ada.example.com mentioned you in the chat']);
	});

	it.each(['select', 'push_results'])('sends the rest when %s fails for one', async (what) => {
		const { ada, stranger, store, relay, titles, clock } = between({});
		store.relays = [relay(stranger, '3lbcdefghij2b'), relay(ada.did, '3lbcdefghij2a')];
		let left = 1;
		const { rpc, selectAll } = store;
		const fail = (now: boolean) => {
			if (now && left-- > 0) throw new StoreError('no', 503);
		};
		store.selectAll = async (path) => (fail(what === 'select'), selectAll(path));
		store.rpc = async (fn, args) => (fail(fn === what), rpc(fn, args));
		await clock.relays(now);
		expect(titles).toContain('@ada.example.com mentioned you in the chat');
	});

	it('counts what was written, once it is known to be from who it says, and not whose it is', async () => {
		const { ada, stranger, store, relay, clock } = between({});
		const from = (did: string, ...items: unknown[]) => ({ ...relay(did, '3lbcdefghij2a'), items });
		const about = relay(ada.did, '3lbcdefghij2a').items[0];
		store.relays = [
			from(ada.did, about, { why: 'news', room: 'chat', what: 'map' }),
			from(ada.did, { why: 'here' }),
			from(ada.did, { ...about, why: 'report', path: '/backroom' }),
			from(ada.did, { why: 'news', room: 'polls' }),
			// Its proof isn't one, so it could be from anyone.
			{ ...from(stranger, { why: 'news', room: 'arcade', what: 'score' }), proof: 'a.b.c' }
		];
		await clock.relays(now);
		const counts = store.calls.filter((c) => c.fn === 'site_wrote');
		expect(counts.map((c) => c.args.p_items)).toEqual([
			[{ room: 'chat', what: 'map' }, { room: 'polls' }]
		]);
	});

	it('counts nothing when nothing was written', async () => {
		const { ada, store, relay, clock } = between({});
		store.relays = [relay(ada.did, '3lbcdefghij2a')];
		await clock.relays(now);
		expect(store.calls.some((c) => c.fn === 'site_wrote')).toBe(false);
	});

	it.each([404, 503])('sends all the same when counting answers %i', async (status) => {
		const { ada, store, relay, titles, clock } = between({});
		const one = relay(ada.did, '3lbcdefghij2a');
		store.relays = [
			{ ...one, items: [...one.items, { why: 'news', room: 'chat', what: 'chat' }] } as typeof one
		];
		const rpc = store.rpc;
		store.rpc = async (fn, args) => {
			if (fn === 'site_wrote') throw new StoreError('no', status);
			return rpc(fn, args);
		};
		expect(await clock.relays(now)).toBe(1);
		expect(titles).toHaveLength(1);
	});

	it('sends what it has claimed when the database fails on a later one', async () => {
		const { ada, stranger, store, relay, titles, clock } = between({});
		store.relays = [relay(ada.did, '3lbcdefghij2a'), relay(stranger, '3lbcdefghij2b')];
		const rpc = store.rpc;
		store.rpc = async (fn, args) => {
			if (fn === 'push_relay_claim' && args?.p_sender === stranger) throw new StoreError('no', 503);
			return rpc(fn, args);
		};
		expect(await clock.relays(now)).toBe(1);
		expect(titles).toEqual(['@ada.example.com mentioned you in the chat']);
	});

	it('holds a relay whose key can’t be asked for, and sends it once it can', async () => {
		let status = 429;
		const { ada, store, relay, titles, clock, asked } = between({ status: () => status });
		store.relays = [relay(ada.did, '3lbcdefghij2a')];
		expect(await clock.relays(now)).toBe(0);
		status = 200;
		expect(await clock.relays(now + 3000)).toBe(0);
		expect(asked()).toBe(1);
		expect(await clock.relays(now + ASK_AGAIN_MS)).toBe(1);
		expect(titles).toEqual(['@ada.example.com mentioned you in the chat']);
		expect(await clock.relays(now + 2 * ASK_AGAIN_MS)).toBe(0);
		expect(titles).toHaveLength(1);
	});

	it('lets a held relay go when it is too old, and one with no key at once', async () => {
		let status = 503;
		const { ada, store, relay, titles, clock } = between({ status: () => status });
		store.relays = [relay(ada.did, '3lbcdefghij2a')];
		expect(await clock.relays(now)).toBe(0);
		status = 200;
		expect(await clock.relays(now + RELAY_STALE_MS + 1)).toBe(0);
		status = 404;
		store.relays = [relay('did:web:other.example.com', '3lbcdefghij2a')];
		expect(await clock.relays(now)).toBe(0);
		status = 200;
		expect(await clock.relays(now + ASK_AGAIN_MS)).toBe(0);
		expect(titles).toEqual([]);
	});

	it('leaves a device’s proof waiting while its key can’t be asked for, and then refuses it', async () => {
		let status = 429;
		const { ada, store, token, clock } = between({ status: () => status });
		const checked = () =>
			store.calls.filter((c) => c.fn === 'push_checked').map((c) => c.args.p_results);
		const proof = token(ada.did, names.REGISTER_METHOD);
		const device = { ...store.subs[0], proof, updated_at: new Date(now).toISOString() };
		store.subs = [device];
		expect(await clock.proofs(now)).toBe(0);
		expect(checked()).toEqual([]);
		status = 200;
		expect(await clock.proofs(now + ASK_AGAIN_MS)).toBe(1);
		expect(checked()).toEqual([[{ endpoint: device.endpoint, proof, did: ada.did }]]);

		status = 429;
		device.proof = token('did:web:other.example.com', names.REGISTER_METHOD);
		expect(await clock.proofs(now + PROOF_WAIT_MS)).toBe(1);
		expect(checked()[1]).toEqual([
			{
				endpoint: device.endpoint,
				proof: device.proof,
				refused: expect.stringMatching(/couldn’t be looked up/)
			}
		]);
	});

	it('follows no redirect when it reads announcements', async () => {
		const asked: [string, unknown][] = [];
		vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
			const url = new URL(address);
			asked.push([url.hostname, init.redirect]);
			const { status, body } = await get(address);
			return new Response(JSON.stringify(body), { status });
		});
		const clock = new PushClock(fakeStore(), quiet, {
			vapid: makeVapidKeys(),
			subject: 'https://example.com',
			announcers: [did],
			plc: 'https://plc.example',
			appview: 'https://appview.example'
		});
		await clock.announcements(now);
		expect(asked).toEqual([
			['plc.example', 'manual'],
			['pds.example.com', 'manual']
		]);
	});

	it('waits an hour when the schema has no push tables, and does nothing without keys', async () => {
		const missing = fakeStore({ missing: true });
		const clock = clockFor(missing);
		expect(await clock.proofs(now)).toBeNull();
		expect(await clock.proofs(now + 60_000)).toBeNull();
		const none = fakeStore();
		const keyless = new PushClock(none, quiet, {
			vapid: null,
			subject: 'x',
			announcers: [did],
			plc: 'https://plc.example',
			appview: 'https://appview.example',
			get
		});
		expect(await keyless.announcements(now)).toBeNull();
		expect(none.calls).toHaveLength(0);
	});
});
