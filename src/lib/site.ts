/** A few facts about the site that more than one page states. */

import type { Tier } from '#lib/directory/members.ts';

export const SITE_NAME = 'simcluster';

/** The group's own line about itself, from its Atmosphere profile. */
export const SITE_LINE = 'A place for the simcluster to hang, collaborate, play, fight, and more.';

export const REPO_URL = 'https://github.com/dame-is/simcluster';

/** The group on Canopy, where membership lives. */
export const GROUP_URL = 'https://simcluster.canopy.site';

/**
 * Who the group's first invitations go to: accounts with these labels in the
 * saved list the Directory reads. The sign-in screens and the About page say so.
 */
export const INVITED_TIERS: readonly Tier[] = ['simcluster', 'simfriends'];
