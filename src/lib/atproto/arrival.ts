/**
 * What to tell someone about their place in the group: as they come back
 * from signing in, and when an invitation turns up for someone already
 * signed in. src/lib/ui/Arrival.svelte shows it; docs/atproto.md maps it.
 */

import type { Tier } from '#lib/directory/members.ts';
import type { Access } from './access.svelte.ts';
import type { Invite, JoinPolicy, Standing } from './group.svelte.ts';
import { isGuest } from './guests.ts';

export type Arrival =
	/** Still finding out: where they stand, or which label they carry. */
	| { kind: 'wait' }
	/** Nothing to tell: signed out, or a member who has confirmed. */
	| { kind: 'none' }
	/**
	 * They are handed their badge (src/lib/ui/Welcome.svelte): they have just
	 * joined or confirmed here, or they did before there was a welcome and
	 * are having it now.
	 */
	| { kind: 'joined' }
	/** A member whose own side of the membership is not written yet. `guest`: they have the guest role. */
	| { kind: 'confirm'; guest: boolean }
	/** Invited. `guest`: they are not on the saved list, so the group asked them in by hand. */
	| { kind: 'invited'; invite: Invite; guest: boolean }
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
	/** Whether the saved list was read and they are not on it. False when it could not be read. */
	unlisted: boolean;
	/** Whether they are owed the welcome: they joined or confirmed here this visit, or did before there was one. */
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
			if (!standing?.confirmed) return { kind: 'confirm', guest: isGuest(standing?.roles) };
			return facts.joined ? { kind: 'joined' } : { kind: 'none' };
		case 'outsider': {
			const invite = facts.invites[0];
			if (invite) {
				// Whether they are asked in as a guest depends on the list, and the words should not change under them.
				if (facts.tier === undefined) return { kind: 'wait' };
				return { kind: 'invited', invite, guest: facts.unlisted };
			}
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
 * When the welcome (src/lib/ui/Welcome.svelte) went live. Anyone whose
 * confirmation is older than this joined before there was one, and was
 * never handed their badge.
 */
export const WELCOME_SINCE = '2026-12-20T20:35:00Z';

/**
 * How long the site goes on making that up to them. After this it stops
 * looking, and this, WELCOME_SINCE and what reads them can come out.
 */
export const WELCOME_OWED_UNTIL = '2027-03-01T00:00:00Z';

/**
 * When a confirmation was written, from the answer the person's own server
 * gives for the record: null when it does not say.
 */
export function confirmedAtOf(answer: unknown): string | null {
	const value = (answer as { value?: unknown } | null)?.value;
	const at = (value as { createdAt?: unknown } | null)?.createdAt;
	return typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : null;
}

/**
 * Whether a member who has confirmed is owed the welcome late: they
 * confirmed before there was one. Someone whose confirmation could not be
 * read (`confirmedAt` is null) is given the benefit of the doubt, which is
 * one reason this has an end.
 */
export function owedWelcome(confirmedAt: string | null, now: number): boolean {
	if (now >= Date.parse(WELCOME_OWED_UNTIL)) return false;
	return confirmedAt === null || Date.parse(confirmedAt) < Date.parse(WELCOME_SINCE);
}

/** The name the welcome is remembered by in this browser, once someone has had it. */
export const welcomedKey = (did: string) => `welcome:${did}`;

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
