import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

/**
 * The address the site is served from, decided when it is built. Signing in
 * with atproto OAuth needs it: the client's id is a URL on this origin, and
 * the sign-in comes back here. Set PUBLIC_SITE_ORIGIN to name it; on Vercel
 * the production address (or, for a preview, the deployment's own address)
 * is used when it is not set. With none, as in `npm run dev`, the site signs
 * in as a loopback client, which works on http://127.0.0.1 only.
 */
function siteOrigin(): string | null {
	const env = process.env;
	const named = env.PUBLIC_SITE_ORIGIN?.trim().replace(/\/+$/, '');
	if (named) return named;
	if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
		return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
	}
	if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
	return null;
}

/**
 * Where the site reads the Crossings board (src/lib/crossings): the
 * consumer's Supabase project, with the key anyone may hold. Set
 * PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_PUBLISHABLE_KEY (an sb_publishable_
 * key; the older anon key works too, as PUBLIC_SUPABASE_ANON_KEY). The key
 * ends up in the site's code for every visitor to read, so a secret or
 * service-role key stops the build. With none, the Crossings page says it
 * isn't connected.
 */
function supabase(): { url: string; key: string } | null {
	const env = process.env;
	const url = env.PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
	const key = (env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.PUBLIC_SUPABASE_ANON_KEY)?.trim();
	if (!url || !key) return null;
	if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
		throw new Error(
			'The Supabase key given to the site is a secret one. The site is public: give it the publishable (or anon) key.'
		);
	}
	return { url, key };
}

/**
 * The public half of the site's VAPID key pair, for push notifications
 * (docs/push.md): a browser subscribes against it, and the consumer signs
 * with the private half. Set PUBLIC_VAPID_KEY; `node consumer/main.ts vapid`
 * makes a pair. It ends up in the site's code for every visitor, as it is
 * meant to, so anything that isn't a 65-byte public key (the private half,
 * say) stops the build. With none, the Settings page says notifications
 * aren't set up.
 */
function pushKey(): string | null {
	const key = process.env.PUBLIC_VAPID_KEY?.trim();
	if (!key) return null;
	const bytes = Buffer.from(key, 'base64url');
	if (
		bytes.length !== 65 ||
		bytes[0] !== 4 ||
		bytes.toString('base64url') !== key.replace(/=+$/, '')
	) {
		throw new Error(
			'PUBLIC_VAPID_KEY is not a VAPID public key (65 bytes, base64url). The site is public: give it the public half only.'
		);
	}
	return key;
}

/** The role an old-style Supabase key (a JWT) carries, if it is one. */
function jwtRole(key: string): string | null {
	const part = key.split('.')[1];
	if (!part) return null;
	try {
		const claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
		return typeof claims?.role === 'string' ? claims.role : null;
	} catch {
		return null;
	}
}

/**
 * Whether the site counts its page views with Vercel Web Analytics
 * (src/lib/analytics.ts). Only Vercel serves the script that counts them,
 * so only a build made on Vercel, production or preview, loads it. `npm run
 * dev`, `npm run preview` and a build for another host leave it out.
 */
function analytics(): boolean {
	return process.env.VERCEL === '1';
}

export default defineConfig({
	define: {
		__SITE_ORIGIN__: JSON.stringify(siteOrigin()),
		__SUPABASE__: JSON.stringify(supabase()),
		__PUSH_KEY__: JSON.stringify(pushKey()),
		__ANALYTICS__: JSON.stringify(analytics())
	},
	// Locally the site signs in as a loopback client, which has to be served from 127.0.0.1.
	server: { host: '127.0.0.1' },
	preview: { host: '127.0.0.1' },
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'consumer/**/*.{test,spec}.ts'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
