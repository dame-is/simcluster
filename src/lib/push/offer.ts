/**
 * The card that offers a member notifications (./Offer.svelte): which ways
 * they could have them, whether they have some already, and where on the site
 * it keeps out of the way. Pure, so it can be tested; ./offer.svelte.ts knows
 * how things stand.
 */

import type { Messaged } from '#lib/dm/dm.ts';
import type { Reach } from './device.ts';
import type { PushState } from './push.svelte.ts';

/** A message on Bluesky, or a notification on the device they are using. */
export type Way = 'bluesky' | 'device';

export type Stands = {
	/** Who Bluesky messages come from, or null when none are being sent. */
	from: string | null;
	/** What they have by Bluesky message, or null when it couldn't be read. */
	now: Messaged | null;
	/** Whether this browser can be sent notifications, and whether they are on in it. */
	reach: Reach;
	state: PushState;
};

/**
 * The ways they could turn them on from here. Bluesky messages come first:
 * they reach every device the person has Bluesky on, and the browser has
 * nothing to ask.
 */
export function waysFor({ from, now, reach, state }: Stands): Way[] {
	return [
		...(from && now ? (['bluesky'] as const) : []),
		...(reach === 'yes' && state === 'off' ? (['device'] as const) : [])
	];
}

/** Whether they have some already, or have said STOP to them: either way they have made up their mind. */
export const decided = ({ now, state }: Stands): boolean =>
	state === 'on' || !!now?.kinds.length || now?.standing === 'stopped';

/** Where it doesn't come up: signing in, in the middle of a game, and where the choices themselves are. */
export const keepsOut = (path: string): boolean =>
	/^\/(oauth|arcade\/[^/]+|settings\/notifications)(\/|$)/.test(path);
