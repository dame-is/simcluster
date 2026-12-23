/**
 * A member's place in the group as this browser keeps it between visits
 * (./saved.ts), so that their next visit opens on the rooms it kept without
 * first waiting for the group's host to say again that they are a member
 * (./group.svelte.ts). The host is asked all the same, and what it says
 * takes the place of this.
 *
 * Only a settled member's is kept: one who has written their own side of the
 * membership. Anyone else has something to be told or to do first, and that
 * is for the host to say. What was kept is read back as anything from
 * outside is: checked, and dropped whole if it does not add up.
 */

import type { Standing } from './group.svelte.ts';

/** What the browser keeps a standing as (./saved.ts). */
export const STANDING_KEPT_AS = 'standing';

type Kept = { v: 1; roles: string[]; actions: string[]; labelSpaces: string[] };

/** The longest list worth believing, and the longest thing in one. */
const MOST = 200;
const LONGEST = 2048;

function strings(value: unknown): string[] | null {
	if (!Array.isArray(value) || value.length > MOST) return null;
	return value.every((one) => typeof one === 'string' && one.length <= LONGEST) ? [...value] : null;
}

/** What to keep of a standing the host has just given, or null when it is not one to open the next visit on. */
export function standingToKeep(standing: Standing | null): Kept | null {
	if (!standing?.member || !standing.confirmed) return null;
	return {
		v: 1,
		roles: [...standing.roles],
		actions: [...standing.actions],
		labelSpaces: [...standing.labelSpaces]
	};
}

/** The standing that was kept, or null when nothing was, or it is not what this keeps. */
export function standingFromKept(raw: unknown): Standing | null {
	if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return null;
	const kept = raw as Partial<Record<keyof Kept, unknown>>;
	const roles = strings(kept.roles);
	const actions = strings(kept.actions);
	const labelSpaces = strings(kept.labelSpaces);
	if (!roles || !actions || !labelSpaces) return null;
	return { member: true, confirmed: true, roles, actions, labelSpaces, request: null };
}
