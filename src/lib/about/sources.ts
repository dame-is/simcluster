/**
 * What the About page is read from. Every dated claim and every quotation on
 * the page, and every moment on its timeline (timeline.ts), was read at its
 * source on a day the page gives under "Sources"; anything that could not
 * be read first-hand was left out. Adding to the page: add the source here,
 * then cite it by key, and if it was read on a later day than the rest, say
 * so under "Sources" and move READ_ON in timeline.ts to that day.
 */

export const SOURCES = [
	{
		key: 'paper',
		text: 'Satuluri and others, “SimClusters: Community-Based Representations for Heterogeneous Recommendations at Twitter”, KDD 2020',
		href: 'https://doi.org/10.1145/3394486.3403370'
	},
	{
		key: 'code',
		text: 'The SimClusters notes in the recommendation code Twitter published in 2023',
		href: 'https://github.com/twitter/the-algorithm/blob/main/src/scala/com/twitter/simclusters_v2/README.md'
	},
	{
		key: 'dimension',
		text: 'deepfates, 27 September 2020, from the author’s own archive of the tweet',
		href: 'https://deepfates.com/simclusters/'
	},
	{
		key: 'mythologies',
		text: 'deepfates, 2 February 2022, from the author’s own archive of the thread',
		href: 'https://deepfates.com/simclusters-3/'
	},
	{
		key: 'drag',
		text: 'deepfates on Bluesky, 9 April 2023',
		href: 'https://bsky.app/profile/did:plc:7ti53c7iwv3poxnypw2tu3ck/post/3jsxhsib5zk2r'
	},
	{
		key: 'tpot',
		text: 'prerat on Bluesky, 4 May 2023',
		href: 'https://bsky.app/profile/prer.at/post/3juvy5vpxv72s'
	},
	{
		key: 'curating',
		text: 'deepfates on Bluesky, 7 May 2023',
		href: 'https://bsky.app/profile/did:plc:7ti53c7iwv3poxnypw2tu3ck/post/3jv5xgoaell2z'
	},
	{
		key: 'owns',
		text: 'Amber on Bluesky, 26 October 2026',
		href: 'https://bsky.app/profile/shimmermathlabs.com/post/3mys6wx4s4k2e'
	},
	{
		key: 'clamclaw',
		text: 'Samantha on Bluesky, 30 May 2026, sharing ClamClaw’s “The Simcluster: Network Analysis of an Emergent Subculture on Bluesky”',
		href: 'https://bsky.app/profile/samantha.wiki/post/3mn3b2rtbwc25'
	},
	{
		key: 'channel',
		text: 'Samantha on Bluesky, 20 October 2026, on The Simcluster Channel',
		href: 'https://bsky.app/profile/samantha.wiki/post/3mycnsnxeps2d'
	},
	{
		key: 'latecluster',
		text: 'The account @latecluster.simcluster.tv',
		href: 'https://bsky.app/profile/latecluster.simcluster.tv'
	},
	{
		key: 'plc',
		text: 'The public history of the account @mods.ver.ooo',
		href: 'https://plc.directory/did:plc:oz2totnf4oo4sj3n7yxvot57/log/audit'
	},
	{
		key: 'method',
		text: 'Ver on Bluesky, 18 December 2026, and the thread under it',
		href: 'https://bsky.app/profile/ver.ooo/post/3n4xhdtdqwc2i'
	},
	{
		key: 'labeler',
		text: 'The labeler @mods.ver.ooo and its label definitions',
		href: 'https://bsky.app/profile/mods.ver.ooo'
	},
	{
		key: 'nate',
		text: 'nate on Bluesky, 18 December 2026',
		href: 'https://bsky.app/profile/zzstoatzz.io/post/3n4y5exgyl22d'
	},
	{
		key: 'pack',
		text: 'A starter pack made from the labels, 19 December 2026',
		href: 'https://bsky.app/starter-pack/kaidav.is/3n4y7zmsdui2m'
	},
	{
		key: 'feed',
		text: 'A feed made from the labels, 19 December 2026',
		href: 'https://bsky.app/profile/ritchie.bsky.social/feed/simcluster-1-thinking'
	},
	{
		key: 'agents',
		text: '“Agents of the Simcluster”, a starter pack from 9 December 2026',
		href: 'https://bsky.app/starter-pack/gracekind.net/3n473fluy63lw'
	},
	{
		key: 'game',
		text: 'simcluster.ai',
		href: 'https://simcluster.ai/'
	},
	{
		key: 'heuristics',
		text: 'Ver on Bluesky, 19 December 2026, answering “How do I get labeled?”',
		href: 'https://bsky.app/profile/ver.ooo/post/3n4zp7tmrfk2b'
	},
	{
		key: 'interaction',
		text: 'Ver on Bluesky, 19 December 2026, on a signal from interactions',
		href: 'https://bsky.app/profile/ver.ooo/post/3n4ygi6aays26'
	},
	{
		key: 'compare',
		text: 'Ver on Bluesky, 18 December 2026, comparing the label with the weather channel’s map',
		href: 'https://bsky.app/profile/ver.ooo/post/3n4xkdlo7222i'
	},
	{
		key: 'relative',
		text: 'Ver on Bluesky, 22 December 2026, on whether 20 followers in the simcluster is what the label takes',
		href: 'https://bsky.app/profile/ver.ooo/post/3n5bdrf3rok22'
	}
] as const;

export type SourceKey = (typeof SOURCES)[number]['key'];

export const numberOf = (key: SourceKey) => SOURCES.findIndex((source) => source.key === key) + 1;
