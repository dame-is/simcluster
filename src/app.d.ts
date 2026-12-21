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

	/** The public half of the site's VAPID key, for push notifications, or null when the build has none (vite.config.ts). */
	const __PUSH_KEY__: string | null;

	/** Whether the site counts its page views with Vercel Web Analytics: built on Vercel (vite.config.ts). */
	const __ANALYTICS__: boolean;
}

export {};
