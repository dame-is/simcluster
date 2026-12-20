/**
 * The bars along the foot of a member's badge (Badge.svelte): stripes worked
 * out from the account's DID, so every badge has its own and an account's
 * are the same each time it is drawn. They are there to look like a code.
 * They are not one: nothing reads them, and the DID is printed under them.
 */

/** How wide one bar or one gap may be, in stripes. */
const WIDEST = 4;

/**
 * The widths, in stripes, of a bar, then a gap, then a bar, turn about. There
 * is an odd number of them, so the row starts and ends on a bar.
 */
export function barsFor(did: string, runs = 41): number[] {
	// The DID mixed down to one number (FNV-1a), which is then stirred once for each width (xorshift).
	let h = 0x811c9dc5;
	for (let i = 0; i < did.length; i++) {
		h ^= did.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	const widths: number[] = [];
	for (let i = 0; i < (runs | 1); i++) {
		h ^= h << 13;
		h >>>= 0;
		h ^= h >>> 17;
		h ^= h << 5;
		h >>>= 0;
		widths.push(1 + (h % WIDEST));
	}
	return widths;
}

/** Where each bar starts and how wide it is, in stripes, and how many stripes the whole row takes. */
export function barsLaidOut(did: string): { bars: { x: number; w: number }[]; width: number } {
	const bars: { x: number; w: number }[] = [];
	let x = 0;
	barsFor(did).forEach((w, i) => {
		if (i % 2 === 0) bars.push({ x, w });
		x += w;
	});
	return { bars, width: x };
}
