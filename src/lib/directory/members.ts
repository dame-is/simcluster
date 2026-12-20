import type { GraphSample } from '#lib/map/networkGraph.ts';
import { keptBy, type FollowFilter, type Relation } from '#lib/relations/read.ts';

/**
 * The directory's view of the graph file the Map room draws: one entry per
 * account, with the things worth knowing about it inside the cluster. All of
 * it comes from the snapshot (static/graph/simcluster.json); names, pictures
 * and bios are read live from Bluesky instead (profiles.svelte.ts).
 */

/** Which of the two labels an account carries. */
export type Tier = 'simcluster' | 'simfriends';

export type Member = {
	/** The account's place in the file's `nodes`. */
	index: number;
	did: string;
	/** The handle as it was when the graph was read. */
	handle: string;
	/** What the account's page is called: its handle, or its DID when the handle is not its alone. */
	slug: string;
	tier: Tier;
	/** The community the account falls in when everyone is drawn together: a letter. */
	community: string;
	/** How many other accounts here it follows that follow it back. */
	mutuals: number;
	/** The kind of server the account lives on, as the file words it. */
	hosting: string;
	/** True when that server is not one of Bluesky's own. */
	independent: boolean;
	/** Anything else the file says about the account, as label and value. */
	facts: [string, string][];
};

export type Directory = {
	/** The day the graph was read, as YYYY-MM-DD. */
	gathered: string;
	members: Member[];
	/** The letters of the communities, in order. */
	communities: string[];
	/** For each account, by index, the indexes of its mutuals. */
	mutuals: number[][];
	bySlug: Map<string, Member>;
};

export const TIER_NAME: Record<Tier, string> = {
	simcluster: 'Simcluster',
	simfriends: 'Simfriends'
};

const key = (name: string) => name.trim().toLowerCase();

/**
 * A name for each account's page, in the order given. A handle is the
 * readable choice, but a few accounts have none that resolves (Bluesky
 * reports them all as `handle.invalid`), so any handle more than one account
 * holds gives way to the DID, which is always the account's alone.
 */
export function slugsFor(accounts: readonly { did: string; handle: string }[]): string[] {
	const held = new Map<string, number>();
	for (const { handle } of accounts) held.set(key(handle), (held.get(key(handle)) ?? 0) + 1);
	return accounts.map(({ did, handle }) =>
		held.get(key(handle)) === 1 && key(handle) !== 'handle.invalid' ? handle : did
	);
}

export function buildDirectory(sample: GraphSample): Directory {
	const facetAt = (name: string) => sample.facets.findIndex((facet) => facet.key === name);
	const group = facetAt('group');
	const hosting = facetAt('hosting');
	// The view with every account in it places each one in a community.
	const everyone = sample.views.find((view) => view.nodes === null);

	const mutuals: number[][] = sample.nodes.map(() => []);
	sample.links.forEach((later, i) => {
		for (const j of later) {
			mutuals[i].push(j);
			mutuals[j]?.push(i);
		}
	});

	const slugs = slugsFor(sample.nodes);
	const members = sample.nodes.map((node, index): Member => {
		const host = hosting < 0 ? undefined : sample.facets[hosting].values[node.f[hosting]];
		const label = group < 0 ? undefined : sample.facets[group].values[node.f[group]]?.label;
		return {
			index,
			did: node.did,
			handle: node.handle,
			slug: slugs[index],
			tier: label === 'Simcluster' ? 'simcluster' : 'simfriends',
			community: everyone?.clusters[everyone.c[index]] ?? '',
			mutuals: mutuals[index].length,
			hosting: host?.label ?? '',
			independent: !!host && !host.muted,
			facts: node.facts ?? []
		};
	});

	return {
		gathered: sample.gathered,
		members,
		communities: everyone?.clusters ?? [],
		mutuals,
		bySlug: new Map(members.map((member) => [key(member.slug), member]))
	};
}

/** The account a page's name stands for. */
export const memberNamed = (directory: Directory, slug: string) => directory.bySlug.get(key(slug));

/** An account's mutuals here, the best connected first. */
export function mutualsOf(directory: Directory, member: Member): Member[] {
	return directory.mutuals[member.index]
		.map((i) => directory.members[i])
		.sort((a, b) => b.mutuals - a.mutuals || a.handle.localeCompare(b.handle));
}

export type Order = 'name' | 'mutuals';
export type Filter = {
	query: string;
	tier: Tier | 'all';
	community: string;
	order: Order;
	/** For someone signed in: only the accounts that stand with them one way. */
	follow?: FollowFilter;
};

/**
 * The members a filter leaves, in order. `nameOf` gives an account's display
 * name where one is known, so a search finds people by the name they go by
 * as well as by handle. `relationOf` gives how the signed-in person stands
 * with an account, for the filter by follows.
 */
export function filterMembers(
	members: readonly Member[],
	filter: Filter,
	nameOf: (member: Member) => string | undefined = () => undefined,
	relationOf: (member: Member) => Relation | undefined = () => undefined
): Member[] {
	const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
	const follow = filter.follow ?? 'all';
	const kept = members.filter((member) => {
		if (filter.tier !== 'all' && member.tier !== filter.tier) return false;
		if (filter.community && member.community !== filter.community) return false;
		if (follow !== 'all' && !keptBy(follow, relationOf(member))) return false;
		if (!words.length) return true;
		const text = `${member.handle} ${nameOf(member) ?? ''}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	return kept.sort((a, b) =>
		filter.order === 'mutuals'
			? b.mutuals - a.mutuals || a.handle.localeCompare(b.handle)
			: a.handle.localeCompare(b.handle)
	);
}
