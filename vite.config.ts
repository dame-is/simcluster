import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-vercel';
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

/**
 * Which OAuth client a new sign-in uses (docs/backend-oauth.md): `bff`, the
 * site's own server (src/routes/api/oauth), or anything else, the browser
 * client, as it always was. Decided when the site is built, because the
 * pages are static and can't ask the server whether it has a key and a
 * database. Set it in the same change as the server's variables. Either
 * way, a sign-in someone already has, of either kind, keeps working.
 */
function authMode(): 'bff' | 'browser' {
	return process.env.PUBLIC_AUTH_MODE?.trim() === 'bff' ? 'bff' : 'browser';
}

/**
 * Anything named PUBLIC_ can end up in the site's code, which every visitor
 * downloads. The backend's signing key, database key and encryption key must
 * never be named so: a build with a name like that stops here.
 */
function noPublicSecrets() {
	const risky = Object.keys(process.env).filter(
		(name) => /^PUBLIC_/.test(name) && /(JWK|SERVICE|SECRET|ENC_KEY|PRIVATE)/i.test(name)
	);
	if (risky.length) {
		throw new Error(
			`These variables look like secrets but are named PUBLIC_, which can put them in the site's code: ${risky.join(', ')}. Rename them without PUBLIC_.`
		);
	}
}

noPublicSecrets();

export default defineConfig({
	define: {
		__SITE_ORIGIN__: JSON.stringify(siteOrigin()),
		__SUPABASE__: JSON.stringify(supabase()),
		__ANALYTICS__: JSON.stringify(analytics()),
		__AUTH_MODE__: JSON.stringify(authMode())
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
			// Every page is still prerendered to a static file (src/routes/+layout.ts).
			// Only the backend sign-in's routes (src/routes/api/oauth, and the client
			// documents beside them) run as functions. iad1 is next to the Supabase
			// project that keeps the sessions (us-east-1); a function elsewhere pays
			// the distance on every database read.
			adapter: adapter({ regions: ['iad1'], maxDuration: 30 })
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
