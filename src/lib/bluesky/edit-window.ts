/**
 * When a post can still be edited, apart from the rest of edit.ts so that a
 * page can offer Edit without loading the composer's text rules.
 */

/** How long after it is taken in a post can be edited, by the AppView's rule. */
export const EDIT_WINDOW_MS = 5 * 60_000;

/**
 * How long the composer offers an edit, counted from when the post was
 * written. Less than the window, which runs from when the AppView took the
 * post in (a little later), so that a slow network or clock does not send an
 * edit just too late to be shown.
 */
export const EDIT_OFFER_MS = 4 * 60_000 + 30_000;

/** Whether a post written at `createdAt` can still be offered for editing at `now`. */
export const canStillEdit = (createdAt: string, now = Date.now()) => {
	const at = Date.parse(createdAt);
	return Number.isFinite(at) && now - at < EDIT_OFFER_MS && now - at > -60_000;
};
