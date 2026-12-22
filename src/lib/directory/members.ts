import { groupColors } from '#lib/map/colors.ts';
import {
	ancestorOf,
	communityLevels,
	MAX_SPLIT,
	type CommunityLevel
} from '#lib/map/networkCommunities.ts';
import type { GraphSample } from '#lib/map/networkGraph.ts';
import { keptBy, type FollowFilter, type Relation } from '#lib/relations/read.ts';
import { networkShare } from './stats.ts';

/**
 * The directory's view of the graph file the Map room draws: one entry per
 * account, with the things worth knowing about it inside the cluster. All of
 * it comes from the snapshot (static/graph/simcluster.json); names, pictures
 * and bios are read live from Bluesky instead (profiles.svelte.ts).
 *
 * The file places each account in a community (A, B, C). The Map room can
 * split those into finer ones (A4, then A4b), which it finds in the browser
 * from the mutuals, and the directory finds the same ones the same way, so
 * an account's card and the map call its place by one name.
 */

/** Which of the two labels an account carries. */
export type Tier = 'simcluster' | 'simfriends';

export type Member = {
	/** The account's place in the file's `nodes`. */
	index: number;
	/**
	 * The number on its card: its place in the file, counted from 1. The file
	 * lists the simcluster label and then simfriends, each sorted by DID, so
	 * the number is a serial and not a rank.
	 */
	number: number;
	did: string;
	/** The handle as it was when the graph was read. */
	handle: string;
	/** What the account's page is called: its handle, or its DID when the handle is not its alone. */
	slug: string;
	tier: Tier;
	/** The community the account falls in when everyone is drawn together: a letter. */
	community: string;
	/**
	 * That community and the finer ones inside it that hold the account, as the
	 * map names them, coarsest first: A, A4, A4b. Shorter where a community is
	 * too small to split or did not divide.
	 */
	path: string[];
	/** How many other accounts here it follows that follow it back. */
	mutuals: number;
	/** The kind of server the account lives on, as the file words it. */
	hosting: string;
	/** True when that server is not one of Bluesky's own. */
	independent: boolean;
	/** Anything else the file says about the account, as label and value. */
	facts: [string, string][];
};

/** A community on any level of the map: one of the file's, or a finer one found inside it. */
export type Group = {
	/** What the map calls it: A, A4, A4b. */
	name: string;
	/** How many times the map is split before it shows: 0 for the file's own. */
	level: number;
	/** How many accounts it holds. */
	size: number;
	/** The colour the map draws it in: its community's ink, darker or lighter for each part. */
	color: string;
	/** The community it was found inside, where it has one. */
	parent?: string;
};

export type Directory = {
	/** The day the graph was read, as YYYY-MM-DD. */
	gathered: string;
	members: Member[];
	/** The letters of the communities, in order. */
	communities: string[];
	/** The communities and the finer ones under them, as the map splits them; by position in `members`. */
	levels: CommunityLevel[];
	/** Every community on every level, by name, coarsest first. */
	groups: Map<string, Group>;
	/** For each account, by index, the indexes of its mutuals. */
	mutuals: number[][];
	bySlug: Map<string, Member>;
	/** The whole network's share on independent hosts, from 0 to 1, where the file gives it (stats.ts). */
	network?: number;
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

	// The finer communities, found as the map finds them: from each account's
	// mutuals, most linked first, which is the order the map hands them over in.
	const ranked = mutuals.map((list) =>
		[...list].sort((a, b) => mutuals[b].length - mutuals[a].length || a - b)
	);
	const levels = everyone
		? communityLevels({ adj: ranked, cluster: everyone.c, clusters: everyone.clusters }, MAX_SPLIT)
		: [];
	const groups = new Map<string, Group>();
	levels.forEach((stack, level) => {
		const colors = groupColors(levels, level);
		const sizes = stack.clusters.map(() => 0);
		for (const c of stack.cluster) sizes[c] += 1;
		stack.clusters.forEach((name, c) => {
			// A community carried over whole keeps its name, and its entry from the level above.
			if (groups.has(name)) return;
			const above = level ? levels[level - 1].clusters[stack.parent[c]] : undefined;
			groups.set(name, { name, level, size: sizes[c], color: colors[c], parent: above });
		});
	});
	const pathOf = (index: number) => [
		...new Set(
			levels.map((stack, level) => {
				const finest = levels[levels.length - 1].cluster[index];
				return stack.clusters[ancestorOf(levels, levels.length - 1, finest, level)];
			})
		)
	];

	const slugs = slugsFor(sample.nodes);
	const members = sample.nodes.map((node, index): Member => {
		const host = hosting < 0 ? undefined : sample.facets[hosting].values[node.f[hosting]];
		const label = group < 0 ? undefined : sample.facets[group].values[node.f[group]]?.label;
		return {
			index,
			number: index + 1,
			did: node.did,
			handle: node.handle,
			slug: slugs[index],
			tier: label === 'Simcluster' ? 'simcluster' : 'simfriends',
			community: everyone?.clusters[everyone.c[index]] ?? '',
			path: pathOf(index),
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
		levels,
		groups,
		mutuals,
		bySlug: new Map(members.map((member) => [key(member.slug), member])),
		network: networkShare(sample)
	};
}

/**
 * Where an account lives, in a few words: its server's name, where the file
 * gives one (accounts off Bluesky's own servers), or else the kind of host.
 */
export const hostedOn = (member: Member) =>
	member.facts.find(([label]) => label === 'PDS')?.[1] ?? member.hosting;

/** The file's community a community sits in: A for A4b, A for A itself, and '' for none. */
export function letterOf(directory: Directory, name: string): string {
	let at = directory.groups.get(name);
	while (at?.parent) at = directory.groups.get(at.parent);
	return at?.name ?? '';
}

/** The account a page's name stands for. */
export const memberNamed = (directory: Directory, slug: string) => directory.bySlug.get(key(slug));

/** An account's mutuals here, the best connected first. */
export function mutualsOf(directory: Directory, member: Member): Member[] {
	return directory.mutuals[member.index]
		.map((i) => directory.members[i])
		.sort((a, b) => b.mutuals - a.mutuals || a.handle.localeCompare(b.handle));
}

export type Order = 'name' | 'mutuals' | 'number';

/** For a member of the group: everyone, only the accounts that have joined it, or only the rest. */
export type JoinedFilter = 'all' | 'joined' | 'notJoined';

export type Filter = {
	query: string;
	tier: Tier | 'all';
	community: string;
	order: Order;
	/** For someone signed in: only the accounts that stand with them one way. */
	follow?: FollowFilter;
	/** Only the accounts that have joined the group, or only those that haven't, going by `roster`. */
	joined?: JoinedFilter;
	/** The DIDs on the group's member list. Without it, the filter by joining keeps everyone. */
	roster?: ReadonlySet<string> | null;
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
	const joined = filter.roster ? (filter.joined ?? 'all') : 'all';
	const kept = members.filter((member) => {
		if (filter.tier !== 'all' && member.tier !== filter.tier) return false;
		if (filter.community && !member.path.includes(filter.community)) return false;
		if (follow !== 'all' && !keptBy(follow, relationOf(member))) return false;
		if (joined !== 'all' && filter.roster!.has(member.did) !== (joined === 'joined')) return false;
		if (!words.length) return true;
		const text = `${member.handle} ${nameOf(member) ?? ''}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	return kept.sort((a, b) =>
		filter.order === 'mutuals'
			? b.mutuals - a.mutuals || a.handle.localeCompare(b.handle)
			: filter.order === 'number'
				? a.number - b.number
				: a.handle.localeCompare(b.handle)
	);
}
