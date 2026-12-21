// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	/** The site's own origin, fixed when it is built, or null when it was not known (vite.config.ts). */
	const __SITE_ORIGIN__: string | null;

	/** The Supabase project the Crossings board is read from, with its public key, or null (vite.config.ts). */
	const __SUPABASE__: { url: string; key: string } | null;

	/** Whether the site counts its page views with Vercel Web Analytics: built on Vercel (vite.config.ts). */
	const __ANALYTICS__: boolean;

	/** Which OAuth client a new sign-in uses: the site's server (`bff`) or the browser (vite.config.ts). */
	const __AUTH_MODE__: 'bff' | 'browser';
}

export {};
