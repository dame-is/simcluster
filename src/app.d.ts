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

	/** The channel of Colibri's the Chat room shows, by its address in atproto, or null for none. */
	const __COLIBRI_CHANNEL__: string | null;
}

export {};
