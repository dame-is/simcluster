/**
 * Page views, counted with Vercel Web Analytics. The counting is done by
 * Vercel's own script, which Vercel serves from the site's origin at
 * /_vercel/insights/script.js once Web Analytics is switched on for the
 * project in its settings there. Until it is, the script isn't found and
 * nothing is counted. The script counts the page a visit starts on, and
 * each move to another page after that: it watches the address, and a
 * change to the query or the fragment alone is not another page.
 *
 * This is Vercel's way in for a plain HTML page, not the @vercel/analytics
 * package. The package's SvelteKit part follows the page through
 * $app/stores, which SvelteKit 3 has taken away, so it throws as it starts.
 * Without it, pages are counted by their address and not by their route:
 * each account's page in the directory is a page of its own.
 *
 * Only a build made on Vercel loads the script (__ANALYTICS__, vite.config.ts).
 */

const SCRIPT = '/_vercel/insights/script.js';

/** What the script is about to send: a page view, or an event (the site sends none). */
export type Sending = { type: 'pageview' | 'event'; url: string };

/**
 * What of it goes, if anything. The fragment never does: on this site it is
 * a place on the page or, coming back from signing in, the sign-in's own
 * code (src/lib/atproto/account.svelte.ts asks for it there).
 *
 * The page a sign-in comes back to isn't counted at all. The first view of a
 * visit carries where the visitor came from, and there that is their own
 * server, whose name can be theirs. They were counted on the page they left
 * from to sign in, and the page they go on to replaces this one in the
 * history, which the script doesn't count either.
 */
export function forCounting(sending: Sending): Sending | null {
	const url = new URL(sending.url);
	if (url.pathname.startsWith('/oauth/')) return null;
	url.hash = '';
	return { ...sending, url: url.href };
}

/**
 * Load the script, once. Whatever it is asked before it arrives waits in a
 * queue, as in Vercel's snippet, so it knows what not to send from its first
 * page view on.
 */
export function countVisits(): void {
	if (!__ANALYTICS__ || window.va) return;
	window.va = (...args) => (window.vaq ??= []).push(args);
	window.va('beforeSend', forCounting);
	const script = document.createElement('script');
	script.src = SCRIPT;
	script.defer = true;
	document.head.append(script);
}

declare global {
	interface Window {
		/** Vercel's script, or until it arrives, a queue for it (vaq). */
		va?: (...args: unknown[]) => void;
		vaq?: unknown[][];
	}
}
