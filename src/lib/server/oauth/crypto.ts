/**
 * Sealing what the database keeps, and the hashes and tokens the sessions
 * use. Server only.
 *
 * Two things in the database would be a disaster to leak: a person's
 * access and refresh tokens (oauth_sessions) and, for a sign-in under way,
 * the private key its tokens will be bound to (oauth_state). Both are
 * sealed with AES-256-GCM under SIMCLUSTER_SESSION_ENC_KEY, which lives in
 * the Vercel project and not with the database. The Supabase project is
 * shared with other apps, and its service key reads all of them, so the
 * database alone has to give away nothing usable. There is no unsealed
 * fallback: the tables start empty, and a missing key fails closed.
 */

import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
	timingSafeEqual
} from 'node:crypto';
import { encKeyBytes } from './env.ts';

const TAG = 'aesgcm-v1';

export type Envelope = { enc: typeof TAG; iv: string; ct: string; tag: string };

export function isEnvelope(value: unknown): value is Envelope {
	if (!value || typeof value !== 'object') return false;
	const v = value as Record<string, unknown>;
	return (
		v.enc === TAG &&
		typeof v.iv === 'string' &&
		typeof v.ct === 'string' &&
		typeof v.tag === 'string'
	);
}

export function seal(value: unknown, rawKey: string): Envelope {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', encKeyBytes(rawKey), iv);
	const ct = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
	return {
		enc: TAG,
		iv: iv.toString('base64'),
		ct: ct.toString('base64'),
		tag: cipher.getAuthTag().toString('base64')
	};
}

export function open<T>(stored: unknown, rawKey: string): T {
	if (!isEnvelope(stored)) throw new Error('What the database holds is not sealed.');
	const decipher = createDecipheriv(
		'aes-256-gcm',
		encKeyBytes(rawKey),
		Buffer.from(stored.iv, 'base64')
	);
	decipher.setAuthTag(Buffer.from(stored.tag, 'base64'));
	const plain = Buffer.concat([
		decipher.update(Buffer.from(stored.ct, 'base64')),
		decipher.final()
	]);
	return JSON.parse(plain.toString('utf8')) as T;
}

/** Lowercase hex SHA-256. The sessions table is keyed on this, never on the token. */
export function sha256Hex(input: string): string {
	return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** 32 random bytes, as hex. */
export function randomToken(): string {
	return randomBytes(32).toString('hex');
}

/** Compare two secrets in constant time, so timing can't guess one byte by byte. */
export function safeEqual(a: string, b: string): boolean {
	const x = Buffer.from(a, 'utf8');
	const y = Buffer.from(b, 'utf8');
	return x.length === y.length && timingSafeEqual(x, y);
}
