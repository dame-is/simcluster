/**
 * A member's roles in the group, as its host gives them
 * (./group.svelte.ts), made ready to show: as chips in the account menu
 * (src/lib/ui/AccountMenu.svelte), and in the line the overview tells a
 * member what they are to the group with. Pure, so it can be tested.
 *
 * The host names roles as it likes (admin, moderator, and whatever else the
 * group's admins have made), so nothing here knows the names but one.
 */

/** The role every member holds. It says only that they are in, which is said another way. */
export const MEMBER_ROLE = 'member';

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
