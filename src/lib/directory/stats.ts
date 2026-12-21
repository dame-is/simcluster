import type { GraphSample } from '#lib/map/networkGraph.ts';
import type { Directory, Tier } from './members.ts';

/**
 * The few figures the head of the Directory shows (Hero.svelte): how many
 * accounts there are, how they split between the two labels and the
 * communities, and how many of each label are on a server of their own
 * rather than Bluesky's, beside the same share for the whole network. All
 * of it is from the graph file, so it is as of the day the file was read.
 */

export type Share = { count: number; of: number };

export type Stats = {
	total: number;
	tiers: Record<Tier, number>;
	/** How many accounts each of the file's communities holds, in the file's order. */
	communities: { name: string; size: number }[];
	/** For each label, how many are on a server other than Bluesky's own, of how many. */
	independent: Record<Tier, Share>;
	/** The same share for the whole network, where the file gives it, from 0 to 1. */
	network?: number;
};

export function statsOf(directory: Directory): Stats {
	const tiers: Record<Tier, number> = { simcluster: 0, simfriends: 0 };
	const independent: Record<Tier, Share> = {
		simcluster: { count: 0, of: 0 },
		simfriends: { count: 0, of: 0 }
	};
	const sizes = new Map(directory.communities.map((name) => [name, 0]));
	for (const member of directory.members) {
		tiers[member.tier]++;
		independent[member.tier].of++;
		if (member.independent) independent[member.tier].count++;
		sizes.set(member.community, (sizes.get(member.community) ?? 0) + 1);
	}
	return {
		total: directory.members.length,
		tiers,
		communities: directory.communities.map((name) => ({ name, size: sizes.get(name) ?? 0 })),
		independent,
		network: directory.network
	};
}

/**
 * The whole network's share on independent hosts, as the graph file's
 * highlights put it ("1.0%", "of the whole network"), from 0 to 1. The
 * file's notes say how it was counted: accounts on the hosts Bluesky's
 * relay knows of, so it is approximate.
 */
export function networkShare(sample: Pick<GraphSample, 'highlights'>): number | undefined {
	const found = sample.highlights?.find((h) => /whole network/i.test(h.label));
	const value = found ? Number.parseFloat(found.value) : Number.NaN;
	return Number.isFinite(value) && value >= 0 && value <= 100 ? value / 100 : undefined;
}

/** A share as a whole percentage, or with one decimal under 10%: "31%", "1.0%". */
export function percent(share: number): string {
	const p = share * 100;
	return p > 0 && p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}
