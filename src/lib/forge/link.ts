import { resolve } from '$app/paths';
import { REPO_URL, TANGLED_URL } from '#lib/site.ts';
import { githubPages, tangledPages } from './code.ts';
import { hrefOf, type Where } from './where.ts';

/** The address of a place in the Tangled room, with the site's base path. */
export const forgeHref = (where: Where): string => resolve(hrefOf(where) as '/tangled');

/** Where things are on Tangled and on GitHub, for a branch. */
export const tangledAt = (ref: string) => tangledPages(TANGLED_URL ?? '', ref);
export const githubAt = (ref: string) => githubPages(REPO_URL, ref);

/**
 * The form for a problem or an idea, saying which page of the site it came
 * from, unless that is the Tangled room itself.
 */
export function reportHref(pathname: string, kind: 'problem' | 'idea' = 'problem'): string {
	const root = resolve('/');
	const path =
		root.length > 1 && pathname.startsWith(root) ? `/${pathname.slice(root.length)}` : pathname;
	const from = path === '/tangled' || path.startsWith('/tangled/') ? null : path;
	return forgeHref({ view: 'new', kind, about: null, from });
}
