/** A few facts about the site that more than one page states. */

import type { Tier } from '#lib/directory/members.ts';

/**
 * The site's name: its address, so that it reads as a place and not as the
 * simcluster itself. Under the mark on Home, the end of each tab's title,
 * the share cards, the install manifest, the sign-in words and the band of a
 * card in the Directory all say it. Until 22 December 2026 it was
 * "simcluster".
 *
 * Three other things keep the bare word, and none of them is this: the
 * simcluster is the scene, GROUP_NAME below is the group, and "simcluster"
 * is one of the two labels.
 */
export const SITE_NAME = 'simcluster.net';

/**
 * What the group calls itself on its own profile, for where that profile
 * hasn't been read yet or can't be: a share card, the Rainshare board, and a
 * sentence waiting for the group's name. The group's handle is simcluster.net
 * (GROUP in src/lib/atproto/config.ts), which is why the two are easy to mix
 * up.
 */
export const GROUP_NAME = 'simcluster';

/**
 * What the site says it is, in one line. Home's description and share card,
 * the overview, a phone's sheet on Home and the install manifest all say it
 * in these words.
 *
 * It is the group's own line from its Atmosphere profile ("a place for the
 * simcluster to hang, collaborate, play, and more") with "a place" made "a
 * third space" on 22 December 2026, so that it reads as one place among
 * others. The profile is changed on Canopy, not here, and still said "a
 * place" that day. The Group page shows the profile's own words and falls
 * back to these.
 *
 * The site is a hangout for the simcluster and not its official site: in a
 * line it is "a third space", in a sentence "a hangout", always with "a".
 * AGENTS.md has the rule, under "Docs are part of the change".
 */
export const SITE_LINE = 'A third space for the simcluster to hang, collaborate, play, and more.';

/**
 * The same in three words: the line under the site's name on the mark's tile
 * on Home, set as a room's line is.
 */
export const SITE_KIND = 'A third space';

/**
 * Whose voice the site is not. Nobody runs the simcluster (the About page
 * has the sources for that), so the site can't speak for it, and Home's note
 * to a visitor says so in these words.
 */
export const SITE_STANDING = 'Nobody runs the simcluster, and this site doesn’t speak for it.';

/**
 * What the group is not. It is how the site knows who the members' rooms
 * are for, and the simcluster itself has nothing to join. The Group page and
 * the invitation that follows signing in say so, where joining is offered.
 */
export const GROUP_STANDING =
	'The group is this hangout’s own. Nobody has to be in it to be part of the simcluster.';

/** The code, on GitHub. Pull requests are opened there, and issues can be too. */
export const REPO_URL = 'https://github.com/dame-is/simcluster';

/** What works, and what doesn't, for a member whose server keeps no spaces (src/lib/atproto/spaceless.svelte.ts). */
export const SPACELESS_URL = `${REPO_URL}/blob/main/docs/atproto.md#a-member-whose-server-keeps-no-spaces`;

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
 * What state the site is in. Home's note to a visitor says it at its foot,
 * in these words. Until 22 December 2026 the mark's tile said it too, where
 * it now says what the site is (SITE_KIND).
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
