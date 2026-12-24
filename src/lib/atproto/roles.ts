/**
 * A member's roles in the group, as its host gives them
 * (./group.svelte.ts), made ready to show as chips on your card in small
 * (src/lib/ui/YourCard.svelte), which the account menu, the overview and
 * the group's page each show. And who among the members looks after the
 * group, for telling them of a report (src/lib/push/relay.ts). Pure, so it
 * can be tested.
 *
 * The host names roles as it likes (admin, moderator, and whatever else the
 * group's admins have made), so the chips know the name of only one,
 * `member`. What someone may do is asked of the host (`powersOf` in
 * ./moderation.ts), never told from a role's name. The host says that only of
 * the person asking, though, so who else to tell goes by the two names every
 * group of its starts with.
 */

/** The role every member holds. It says only that they are in, which is said another way. */
export const MEMBER_ROLE = 'member';

/** The roles whose holders read what members report. */
const MODERATING: readonly string[] = ['admin', 'moderator'];

/** The group's admins and moderators, by DID, in the member list's order. */
export const moderatorsAmong = (
	members: readonly { did: string; roles: readonly string[] }[]
): string[] =>
	members.filter((m) => m.roles.some((role) => MODERATING.includes(role))).map((m) => m.did);

/** The longest a role's name is shown at: a host's mistake should not fill a menu. */
export const ROLE_MAX = 40;

/**
 * The roles worth naming, in the host's order: every one but `member`, each
 * once, with the space round it gone, and cut short where it runs long.
 */
export function rolesWorn(roles: readonly string[] | null | undefined): string[] {
	const worn = new Set<string>();
	for (const role of roles ?? []) {
		if (typeof role !== 'string') continue;
		const name = role.trim();
		if (!name || name === MEMBER_ROLE) continue;
		worn.add(name.length > ROLE_MAX ? `${name.slice(0, ROLE_MAX - 1)}…` : name);
	}
	return [...worn];
}
