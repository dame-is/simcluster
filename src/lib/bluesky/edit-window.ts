/**
 * When a post can still be edited, apart from the rest of edit.ts so that a
 * page can offer Edit without loading the composer's text rules.
 */

/**
 * How long the composer offers an edit, counted from when the post was
 * written. Less than the AppView's own window, five minutes from when it took
 * the post in (a little later), so that a slow network or clock does not send
 * an edit just too late to be shown.
 */
export const EDIT_OFFER_MS = 4 * 60_000 + 30_000;

/** Whether a post written at `createdAt` can still be offered for editing at `now`. */
export const canStillEdit = (createdAt: string, now = Date.now()) => {
	const at = Date.parse(createdAt);
	return Number.isFinite(at) && now - at < EDIT_OFFER_MS && now - at > -60_000;
};
