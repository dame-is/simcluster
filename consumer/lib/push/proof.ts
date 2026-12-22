/**
 * Checking that a device is someone's (docs/push.md): the browser hands in
 * service auth, a token the person's own server signed with their account's
 * signing key (https://atproto.com/specs/xrpc#inter-service-authentication-jwt).
 * The account is the token's issuer; the key that must have signed it is the
 * one their DID document names for `#atproto`.
 *
 * Only a token for this audience and this one method is taken, so one meant
 * for any other service, or minted for anything else, can't be used here.
 */

import { createPublicKey, ECDH, verify, type KeyObject } from 'node:crypto';
import { didDocUrl, getDoc, type FetchJson } from '../net.ts';
import { didOrNull } from '../parse.ts';

/**
 * Whose a proof is, why it was refused, or why that can't be told for now: the
 * key couldn't be asked for, and the same proof may hold a little later.
 */
export type Checked = { did: string } | { refused: string } | { unasked: string };

/** How far a token's times may be from ours, for servers' clocks. */
const SKEW_S = 60;
/** The longest a token may have been made to last. A person's server signs up to an hour ahead. */
const LONGEST_S = 60 * 60 + SKEW_S;

const fromB64url = (text: string) => Buffer.from(text, 'base64url');

function part(text: string): Record<string, unknown> | null {
	try {
		const value = JSON.parse(fromB64url(text).toString('utf8'));
		return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
	} catch {
		return null;
	}
}

// ── Keys ──

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58(text: string): Buffer | null {
	let n = 0n;
	for (const c of text) {
		const i = BASE58.indexOf(c);
		if (i < 0) return null;
		n = n * 58n + BigInt(i);
	}
	const bytes: number[] = [];
	while (n > 0n) {
		bytes.unshift(Number(n % 256n));
		n /= 256n;
	}
	for (const c of text) {
		if (c !== '1') break;
		bytes.unshift(0);
	}
	return Buffer.from(bytes);
}

type Curve = { node: string; jwk: string; alg: string };
const P256: Curve = { node: 'prime256v1', jwk: 'P-256', alg: 'ES256' };
const K256: Curve = { node: 'secp256k1', jwk: 'secp256k1', alg: 'ES256K' };

/** A compressed point, as a key node:crypto can check signatures with. */
function keyOf(curve: Curve, compressed: Buffer): KeyObject | null {
	if (compressed.length !== 33) return null;
	try {
		const full = ECDH.convertKey(
			compressed,
			curve.node,
			undefined,
			undefined,
			'uncompressed'
		) as Buffer;
		return createPublicKey({
			key: {
				kty: 'EC',
				crv: curve.jwk,
				x: full.subarray(1, 33).toString('base64url'),
				y: full.subarray(33, 65).toString('base64url')
			},
			format: 'jwk'
		});
	} catch {
		return null;
	}
}

/**
 * The key a verification method holds: a Multikey (multibase base58btc, with
 * the multicodec for p256-pub, 0x80 0x24, or secp256k1-pub, 0xe7 0x01, before
 * the compressed point), or one of the two older types, which name the curve
 * and carry the point bare.
 */
export function methodKey(method: unknown): { curve: Curve; key: KeyObject } | null {
	if (!method || typeof method !== 'object') return null;
	const { type, publicKeyMultibase } = method as Record<string, unknown>;
	if (typeof publicKeyMultibase !== 'string' || !publicKeyMultibase.startsWith('z')) return null;
	// A real one is under 50 characters.
	if (publicKeyMultibase.length > 100) return null;
	const bytes = base58(publicKeyMultibase.slice(1));
	if (!bytes) return null;
	let curve: Curve;
	let point: Buffer;
	if (type === 'Multikey') {
		if (bytes[0] === 0x80 && bytes[1] === 0x24) curve = P256;
		else if (bytes[0] === 0xe7 && bytes[1] === 0x01) curve = K256;
		else return null;
		point = bytes.subarray(2);
	} else if (type === 'EcdsaSecp256r1VerificationKey2019') {
		curve = P256;
		point = bytes;
	} else if (type === 'EcdsaSecp256k1VerificationKey2019') {
		curve = K256;
		point = bytes;
	} else {
		return null;
	}
	const key = keyOf(curve, point);
	return key ? { curve, key } : null;
}

/**
 * The account's signing key, from its DID document: the method whose id ends in
 * #atproto. Throws when the document couldn't be asked for, since that says
 * nothing about the key.
 */
export async function signingKey(
	did: string,
	plc?: string,
	get: FetchJson = getDoc
): Promise<{ curve: Curve; key: KeyObject } | null> {
	const url = didDocUrl(did, plc);
	if (!url) return null;
	const { status, body } = await get(url);
	if (status === 0 || status === 429 || status >= 500) throw new Error(`${url}: ${status}`);
	if (status !== 200 || body?.id !== did || !Array.isArray(body?.verificationMethod)) return null;
	const method = body.verificationMethod.find(
		(m: { id?: unknown }) =>
			typeof m?.id === 'string' && (m.id === '#atproto' || m.id === `${did}#atproto`)
	);
	return methodKey(method);
}

// ── Tokens ──

export type ProofOptions = {
	audience: string;
	method: string;
	now?: number;
	/** The account's signing key; by default read from its DID document. */
	keyOf?: (did: string) => Promise<{ curve: Curve; key: KeyObject } | null>;
};

/** Said of a proof whose key couldn't be asked for. */
export const UNASKED = 'The account’s signing key couldn’t be looked up.';

/** Check a proof. Never throws: a refusal says why, in a few words the Settings page can show. */
export async function checkProof(token: string, options: ProofOptions): Promise<Checked> {
	const now = Math.floor((options.now ?? Date.now()) / 1000);
	const pieces = token.split('.');
	if (pieces.length !== 3) return { refused: 'The proof isn’t a token.' };
	const [h, p, s] = pieces;
	const header = part(h);
	const claims = part(p);
	if (!header || !claims) return { refused: 'The proof can’t be read.' };

	const did = didOrNull(claims.iss);
	if (!did) return { refused: 'The proof doesn’t say whose it is.' };
	if (claims.aud !== options.audience) return { refused: 'The proof is for another service.' };
	if (claims.lxm !== options.method) return { refused: 'The proof is for something else.' };
	const exp = claims.exp;
	if (typeof exp !== 'number' || exp + SKEW_S < now)
		return { refused: 'The proof ran out before it was checked.' };
	if (exp - now > LONGEST_S)
		return { refused: 'The proof lasts longer than a server signs one for.' };
	if (typeof claims.iat === 'number' && claims.iat - SKEW_S > now)
		return { refused: 'The proof was made in the future.' };

	let signer: { curve: Curve; key: KeyObject } | null;
	try {
		signer = await (options.keyOf ?? ((d) => signingKey(d)))(did);
	} catch {
		return { unasked: UNASKED };
	}
	if (!signer) return { refused: 'The account’s signing key couldn’t be found.' };
	if (header.alg !== signer.curve.alg)
		return { refused: 'The proof is signed with another kind of key.' };

	const signature = fromB64url(s);
	if (signature.length !== 64) return { refused: 'The proof’s signature isn’t one.' };
	const good = verify(
		'sha256',
		Buffer.from(`${h}.${p}`),
		{ key: signer.key, dsaEncoding: 'ieee-p1363' },
		signature
	);
	return good ? { did } : { refused: 'The proof’s signature doesn’t match the account.' };
}
