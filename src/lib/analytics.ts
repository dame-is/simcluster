/**
 * Page views, counted with Vercel Web Analytics. The counting is done by
 * Vercel's own script, which Vercel serves from the site's origin once Web
 * Analytics is switched on in the project's settings. Until then the script
 * isn't found and nothing is counted. It watches the address, and a change to
 * the query or the fragment alone is not another page.
 *
 * This is Vercel's way in for a plain HTML page. The @vercel/analytics
 * package follows the page through $app/stores, which SvelteKit 3 has taken
 * away, so it throws as it starts.
 *
 * Only a build made on Vercel loads the script (__ANALYTICS__, vite.config.ts).
 */

const SCRIPT = '/_vercel/insights/script.js';

/** What the script is about to send: a page view, or an event (the site sends none). */
export type Sending = { type: 'pageview' | 'event'; url: string };

/**
 * What of it goes, if anything. The fragment never does: coming back from
 * signing in, it is the sign-in's own code.
 *
 * The page a sign-in comes back to isn't counted at all. The first view of a
 * visit carries where the visitor came from, and there that is their own
 * server, whose name can be theirs. They were counted on the page they left
 * from to sign in.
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
