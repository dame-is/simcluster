/**
 * How a length of time in a track is written. Apart from ./plyr.ts because
 * the little player, which is on every page, needs only this from it.
 */

/** "3:07", or "1:02:09" for an hour or more. */
export function clockTime(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = String(s % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
