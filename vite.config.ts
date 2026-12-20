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

export default defineConfig({
	define: {
		__SITE_ORIGIN__: JSON.stringify(siteOrigin())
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
