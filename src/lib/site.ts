/** A few facts about the site that more than one page states. */

import type { Tier } from '#lib/directory/members.ts';

export const SITE_NAME = 'simcluster';

/** The group's own line about itself, from its Atmosphere profile. */
export const SITE_LINE = 'A place for the simcluster to hang, collaborate, play, and more.';

/** The code, on GitHub. Pull requests are opened there, and issues can be too. */
export const REPO_URL = 'https://github.com/dame-is/simcluster';

/**
 * The code on Tangled, under the group's own account. It is a copy of main,
 * pushed there from GitHub by .github/workflows/mirror-tangled.yml, so pull
 * requests stay on GitHub. The site's Tangled room (src/lib/forge) reads the
 * code from here and files issues here. The site's own links to its code
 * (Home's note to a visitor, the list of places, the overview, the About
 * page) go to that room, and the room links out to here and to GitHub. Null
 * leaves the room with nothing to read.
 */
export const TANGLED_URL: string | null = 'https://tangled.org/simcluster.net/simcluster';

/**
 * The group's account on Bluesky. The link is written for bsky.app, and
 * opens in whichever app the visitor reads Bluesky with (src/lib/clients).
 */
export const BLUESKY_HANDLE = 'simcluster.net';
export const BLUESKY_URL = `https://bsky.app/profile/${BLUESKY_HANDLE}`;

/**
 * What state the site is in. Home says it on the mark's tile and in its note
 * to a visitor, in these words.
 */
export const SITE_STATE = 'Work in progress';

/**
 * The group on Canopy, where membership lives: the address Canopy gave it.
 * The group's handle is simcluster.net now (GROUP in src/lib/atproto/config.ts),
 * but Canopy keeps serving the group at this address unless it is told to
 * serve it at the handle's own domain, which would make this address
 * redirect there. If that is ever turned on, change this.
 */
export const GROUP_URL = 'https://simcluster.canopy.site';

/**
 * Who the group's first invitations go to: accounts with these labels in the
 * saved list the Directory reads. The sign-in screens and the About page say so.
 */
export const INVITED_TIERS: readonly Tier[] = ['simcluster', 'simfriends'];
