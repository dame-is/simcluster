/**
 * Guests: people the group has asked in by hand, whether or not they carry
 * one of the labels its invitations follow (INVITED_TIERS in
 * src/lib/site.ts). A guest is a member like any other to the group's host.
 * They hold the `member` role, which is what opens the rooms, and the
 * `guest` role beside it, which grants nothing and only says how they came.
 * The site reads it to hand them a guest pass in place of a badge, and to
 * change its words where they would otherwise be about the label.
 *
 * An invitation cannot name a role (org.atgrp.invite holds two dates and a
 * note), so someone who accepts one is a plain member until an admin gives
 * them the role in Canopy's console. The two screens that come before that,
 * the invitation and the welcome, go by the saved list instead: someone who
 * is not on it was asked in by hand (./arrival.ts, src/lib/ui/Welcome.svelte).
 *
 * Pure, so it can be tested. ./group.svelte.ts holds what is read.
 */

/** The role's id in the group. An admin makes it once, with no permissions. */
export const GUEST_ROLE = 'guest';

/** Whether someone with these roles is a guest. */
export const isGuest = (roles: readonly string[] | undefined): boolean =>
	!!roles?.includes(GUEST_ROLE);

/** The guests among the group's members, by DID. */
export const guestsAmong = (
	members: readonly { did: string; roles: readonly string[] }[]
): Set<string> => new Set(members.filter((m) => isGuest(m.roles)).map((m) => m.did));

/** The roles worth naming after "member" or "guest", which say themselves. */
export const otherRoles = (roles: readonly string[]): string[] =>
	roles.filter((role) => role !== 'member' && role !== GUEST_ROLE);

/** What someone in the group is told they are to it: "You are a guest of simcluster." */
export function standingLine(roles: readonly string[], groupName: string): string {
	const others = otherRoles(roles);
	const what = isGuest(roles) ? 'guest' : 'member';
	return `You are a ${what} of ${groupName}${others.length ? ` (${others.join(', ')})` : ''}.`;
}

/**
 * Whether the welcome hands someone a guest pass. The role says so where
 * they have it. Someone who has only just joined may not have been given it
 * yet, so for them not being on the saved list says it too, as long as the
 * group is invite-only: in one that anybody can join, or ask to, being off
 * the list only means they came in by that door. `onList` is
 * undefined while the list is being read, and when it could not be: then
 * only the role counts, so a list that failed to load makes nobody a guest.
 */
export const handedPass = (facts: {
	roles: readonly string[] | undefined;
	justJoined: boolean;
	inviteOnly: boolean;
	onList: boolean | undefined;
}): boolean =>
	isGuest(facts.roles) || (facts.justJoined && facts.inviteOnly && facts.onList === false);
