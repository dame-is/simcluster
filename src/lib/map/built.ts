/*
 * The finer communities the build found for the graph the site ships with
 * (found.ts has how and why), and the way the Map and the Directory ask for
 * a view's communities: from these where the view is one the build saw, and
 * worked out in the browser where it is not.
 *
 * vite.config.ts fixes `__LEVELS__` when the site is built, and for the dev
 * server and the tests when they start. It is apart from found.ts because
 * the build runs that file before there is a `__LEVELS__` to read.
 */

import { pick, type Found, type Ground } from './found.ts';
import type { CommunityLevel } from './networkCommunities.ts';

/** What the build found: one entry for each view of static/graph/simcluster.json. */
export const BUILT: readonly Found[] = __LEVELS__;

/** A view's communities and `depth` levels of finer ones under them. */
export const levelsOf = (ground: Ground, depth: number): CommunityLevel[] =>
	pick(ground, depth, BUILT);
