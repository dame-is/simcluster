// SvelteKit's own types, which the site leaves as they come
// (https://svelte.dev/docs/kit/types#app.d.ts), and the values vite.config.ts
// fixes when the site is built.
declare global {
	namespace App {}

	/** The site's own origin, or null when it was not known. */
	const __SITE_ORIGIN__: string | null;

	/** The Supabase project the Crossings board is read from, with its public key, or null. */
	const __SUPABASE__: { url: string; key: string } | null;

	/**
	 * The public half of the site's VAPID key, for push notifications, or null
	 * when the build has none.
	 */
	const __PUSH_KEY__: string | null;

	/** Whether the site counts its page views with Vercel Web Analytics: built on Vercel. */
	const __ANALYTICS__: boolean;

	/** Whether the site counts how much its rooms are used: the live site only. */
	const __USAGE__: boolean;

	/** The finer communities of the Map's graph, found as the site was built (src/lib/map/built.ts). */
	const __LEVELS__: import('#lib/map/found.ts').Found[];
}

export {};
