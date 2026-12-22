/** Record keys, kept apart from records.ts so that writing a Bluesky post does not load the rooms' lexicons. */

const S32 = '234567abcdefghijklmnopqrstuvwxyz';
/** What a TID looks like: a record key as this site makes them. */
export const TID = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;
const CLOCK_ID = BigInt(Math.floor(Math.random() * 1024));
let lastMicros = 0;

/**
 * A new record key: a TID, the time in microseconds and a random clock id,
 * in sortable base32 (https://atproto.com/specs/tid). Each key is later than
 * the last one made here, even within one millisecond.
 */
export function tid(now = Date.now()): string {
	let micros = now * 1000;
	if (micros <= lastMicros) micros = lastMicros + 1;
	lastMicros = micros;
	let n = (BigInt(micros) << 10n) | CLOCK_ID;
	let out = '';
	for (let i = 0; i < 13; i++) {
		out = S32[Number(n & 31n)] + out;
		n >>= 5n;
	}
	return out;
}

/**
 * When a TID was made, in milliseconds: the time it carries, as `tid` puts
 * it in. Null for anything that is not a TID.
 */
export function tidTime(key: string): number | null {
	if (!TID.test(key)) return null;
	let n = 0n;
	for (const char of key) n = (n << 5n) | BigInt(S32.indexOf(char));
	return Number(n >> 10n) / 1000;
}
