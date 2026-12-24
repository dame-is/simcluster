/**
 * When a new version of the site is brought into a tab that is already open.
 *
 * A tab goes on running the code it was opened with, for days if it is left
 * open, or for as long as a phone keeps the installed app. SvelteKit asks
 * whether there is a newer build each time the tab is looked at again and
 * every so often between (`version` in vite.config.ts). This says what is
 * done once there is, and ./NewVersion.svelte does it:
 *
 * - The next time someone goes to another page, it is loaded from the server
 *   instead of drawn here, so the new version comes with it.
 * - A page nobody has touched for a while is loaded again where it stands:
 *   as the person comes back to it, or while it sits open in view.
 * - Otherwise a line at the foot of the window offers it.
 *
 * Neither of the first two happens while it would lose something (./stake.ts).
 *
 * Pure, so it can be tested.
 */

/** How long nobody has to have touched the page before it is loaded again by itself. */
export const UNTOUCHED = 5 * 60_000;
/** How long after someone comes back the page can still be loaded again under them. */
export const JUST_BACK = 3_000;
/** How long the new version has to have been out before the line offers it: most tabs have it by then. */
export const OFFER_AFTER = 60_000;
/** How long a tab that loaded the page and got the version it had already leaves it before trying again. */
const AGAIN = 10 * 60_000;

/** What loading a page would lose. */
export type Stake = {
	/** Something is on its way to someone's server. */
	writing: boolean;
	/** Words written and not sent, which only this tab has. */
	words: boolean;
	/** A track is in the little player. */
	player: boolean;
	/** The page has something on it: a field filled in, a dialog open, a video, a game. */
	page: boolean;
};

/** Whether going to another page may load it from the server. What belongs to the page left behind goes either way. */
export const mayComeAlong = ({ writing, words, player }: Stake): boolean =>
	!writing && !words && !player;

/** Whether the page may be loaded again where it stands. */
export const mayLoadAgain = (stake: Stake): boolean => mayComeAlong(stake) && !stake.page;

/** Whether going from one address to another is going to another page, and not to another part of the same one. */
export const toAnotherPage = (from: URL, to: URL): boolean => from.pathname !== to.pathname;

/** What the line says would be lost, for someone about to press its button. */
export function warning({ words, player }: Pick<Stake, 'words' | 'player'>): string | null {
	if (words) return 'Send what you’ve written first: loading it clears anything you haven’t sent.';
	if (player) return 'The player will close.';
	return null;
}

// ── What is kept across the loading ──

/**
 * Where the tab keeps, while a page is loaded for a new version, which
 * version it left and where it was. The script under the splash in
 * src/app.html looks for it by the same name, to say what is loading, and
 * leaves one itself when the page is too old to start (src/lib/ui/splash.ts).
 */
export const LEFT = 'simcluster:new-version';

export type Left = {
	/** The version the tab was running. */
	version: string;
	at: number;
	/** The page that is being loaded, and how far down to be on it, if not at its top. */
	href?: string;
	y?: number;
	/** Whether the chat over a room was open: it stays open from room to room. */
	chat?: boolean;
};

/** How long after a page was asked for it is still taken to be the one arriving. */
const ARRIVING = 60_000;

export function readLeft(raw: string | null): Left | null {
	try {
		const left = JSON.parse(raw ?? 'null') as Partial<Left> | null;
		if (typeof left?.version !== 'string' || typeof left.at !== 'number') return null;
		return {
			version: left.version,
			at: left.at,
			href: typeof left.href === 'string' ? left.href : undefined,
			y: typeof left.y === 'number' ? left.y : undefined,
			chat: left.chat === true
		};
	} catch {
		return null;
	}
}

/** What to put back on the page at `href`, if it is the one that was being loaded. */
export function putBack(
	left: Left | null,
	href: string,
	now: number
): { y: number; chat: boolean } {
	const here = !!left && left.href === href && now - left.at < ARRIVING;
	return { y: here ? (left.y ?? 0) : 0, chat: here && !!left.chat };
}

/**
 * Whether a tab running `version` may load a page by itself for a newer one.
 * One that has just done so and still has the version it left (a server that
 * hasn't caught up, or no network) would only go round and round.
 */
export const mayTry = (left: Left | null, version: string, now: number): boolean =>
	left?.version !== version || now - left.at >= AGAIN;
