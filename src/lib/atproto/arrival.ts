/**
 * What to tell someone about their place in the group: as they come back
 * from signing in, and when an invitation turns up for someone already
 * signed in. src/lib/ui/Arrival.svelte shows it; docs/atproto.md maps it.
 */

import type { Tier } from '#lib/directory/members.ts';
import type { Access } from './access.svelte.ts';
import type { Invite, JoinPolicy, Standing } from './group.svelte.ts';

export type Arrival =
	/** Still finding out: where they stand, or which label they carry. */
	| { kind: 'wait' }
	/** Nothing to tell: signed out, or a member who has confirmed. */
	| { kind: 'none' }
	/** They have just joined, or confirmed, here: they are handed their card (src/lib/ui/Welcome.svelte). */
	| { kind: 'joined' }
	/** A member whose own side of the membership is not written yet. */
	| { kind: 'confirm' }
	| { kind: 'invited'; invite: Invite }
	/** Their request to join is waiting on the group. */
	| { kind: 'waiting'; since: string }
	/** Not a member and not invited. `tier` is the label the saved list gives them, if any. */
	| { kind: 'outsider'; policy: JoinPolicy | undefined; tier: Tier | null }
	| { kind: 'unknown'; error: string };

export type Facts = {
	access: Access;
	standing: Standing | null;
	invites: readonly Invite[];
	policy: JoinPolicy | undefined;
	/** The label the saved list gives the account: null for none, undefined until it has been read. */
	tier: Tier | null | undefined;
	/** Whether they joined or confirmed here, this visit, and have not been welcomed yet. */
	joined: boolean;
};

export function arrivalFor(facts: Facts): Arrival {
	const { access, standing } = facts;
	switch (access.kind) {
		case 'checking':
			return { kind: 'wait' };
		case 'out':
			return { kind: 'none' };
		case 'unknown':
			return { kind: 'unknown', error: access.error };
		case 'member':
			if (!standing?.confirmed) return { kind: 'confirm' };
			return facts.joined ? { kind: 'joined' } : { kind: 'none' };
		case 'outsider': {
			const invite = facts.invites[0];
			if (invite) return { kind: 'invited', invite };
			if (standing?.request) return { kind: 'waiting', since: standing.request.createdAt };
			// Only an invite-only group's words depend on the label.
			if (facts.policy === 'invite' && facts.tier === undefined) return { kind: 'wait' };
			return { kind: 'outsider', policy: facts.policy, tier: facts.tier ?? null };
		}
	}
}

/**
 * The name a screen is remembered by once it has been put away, so it does
 * not come back on every visit. Only what is still waiting on the person
 * has one: an invitation, and a membership to confirm.
 */
export function seenKey(arrival: Arrival, did: string): string | null {
	if (arrival.kind === 'invited') return `invite:${did}:${arrival.invite.createdAt}`;
	if (arrival.kind === 'confirm') return `confirm:${did}`;
	return null;
}

/**
 * Whether to open the screen. Someone who has just joined is welcomed,
 * wherever they joined from: the screen, a locked room, the Group page.
 * Coming back from signing in, anything there is to tell. Otherwise only what
 * waits on them and has not been put away in this browser.
 */
export function worthTelling(arrival: Arrival, fresh: boolean, seen: boolean): boolean {
	if (arrival.kind === 'wait' || arrival.kind === 'none') return false;
	if (arrival.kind === 'joined' || fresh) return true;
	return (arrival.kind === 'invited' || arrival.kind === 'confirm') && !seen;
}
