/**
 * Where a guest's pass is: their place on the Guests page of the Directory
 * (./GuestsList.svelte), which stands in for the page an account on the
 * saved list has (/directory/[account]). Every link to a guest's pass comes
 * from here. A guest has no page of their own, because each account's page
 * is written when the site is built and anyone can read it, and who is in
 * the group is for its members only.
 */

import { resolve } from '$app/paths';

/** The address of someone's pass on the Guests page. */
export const passHref = (did: string) => `${resolve('/directory/guests')}#${did}`;
