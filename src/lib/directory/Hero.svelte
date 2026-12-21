<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import ClusterMap from './ClusterMap.svelte';
	import { communityColor, shortDate } from './load.ts';
	import { TIER_NAME, type Directory, type Tier } from './members.ts';
	import { percent, statsOf } from './stats.ts';

	/**
	 * The head of the Directory: what is in it, in a few figures and a map.
	 *
	 * On the left, how many accounts there are, the one large figure, and how
	 * they split between the two labels (a bar, solid for simcluster and an
	 * outline for simfriends, as each card marks its label). Under that, how
	 * many of each label are on a server of their own and not Bluesky's,
	 * beside the same share for the whole network, which is where the
	 * cluster stands out most, with the way to the servers themselves.
	 *
	 * On the right, everyone on the map (ClusterMap.svelte), following the
	 * list: what the search and the filters leave is drawn in colour. Its
	 * key names the three communities and picks one, which is the filter by
	 * community the list used to have a row of buttons for.
	 *
	 * Every figure is the graph file's, as of the day it was read.
	 */
	let {
		directory,
		hosts,
		lit,
		community,
		onpick
	}: {
		directory: Directory;
		/** How many servers the accounts are on, for the way to the Hosts list. */
		hosts: number;
		/** The accounts the list shows now, by index; null when it shows everyone. */
		lit: ReadonlySet<number> | null;
		/** The community picked, at any level, or ''. */
		community: string;
		/** Pick a community by its letter, or '' for all of them. */
		onpick: (letter: string) => void;
	} = $props();

	const stats = $derived(statsOf(directory));
	const TIERS: Tier[] = ['simcluster', 'simfriends'];

	/** The file's community the one picked sits in: A for A4b. */
	const letter = $derived.by(() => {
		let at = directory.groups.get(community);
		while (at?.parent) at = directory.groups.get(at.parent);
		return at?.name ?? '';
	});

	const meters = $derived([
		...TIERS.map((tier) => ({
			key: tier,
			name: TIER_NAME[tier],
			share: stats.independent[tier].of
				? stats.independent[tier].count / stats.independent[tier].of
				: 0,
			title: `${stats.independent[tier].count} of ${stats.independent[tier].of} labelled ${tier}`,
			context: false
		})),
		...(stats.network === undefined
			? []
			: [
					{
						key: 'network',
						name: 'Whole network',
						share: stats.network,
						title:
							'Accounts on hosts Bluesky’s relay knows of, other than Bluesky’s own; approximate',
						context: true
					}
				])
	]);
</script>

<!-- What stands in for the head while the list is read: the same two columns, empty. -->
{#snippet bones()}
	<section class="hero card panel waiting" aria-hidden="true">
		<div class="figures">
			<i class="bone" data-shape="block" style:--bone-w="5em" style:--bone-h="56px"></i>
			<i class="bone" style:--bone-w="min(100%, 22em)"></i>
			<i class="bone" data-shape="block" style:--bone-h="8px"></i>
			<i class="bone" style:--bone-w="14em"></i>
			<i class="bone" style:--bone-w="min(100%, 26em)"></i>
			<i class="bone" style:--bone-w="min(100%, 26em)"></i>
		</div>
		<div class="place">
			<div class="map-bone"><i class="bone" data-shape="block"></i></div>
		</div>
	</section>
{/snippet}

<section class="hero card panel" aria-label="The Directory in figures">
	<div class="figures">
		<div class="total">
			<p class="figure display">{stats.total.toLocaleString('en-US')}</p>
			<p class="caption">
				accounts labelled simcluster or simfriends, as of {shortDate(directory.gathered)}
			</p>
		</div>

		<div class="split">
			<div
				class="bar"
				role="img"
				aria-label={TIERS.map((tier) => `${stats.tiers[tier]} ${TIER_NAME[tier]}`).join(', ')}
			>
				{#each TIERS as tier (tier)}
					<i data-tier={tier} style:flex-grow={stats.tiers[tier]}></i>
				{/each}
			</div>
			<ul class="key">
				{#each TIERS as tier (tier)}
					<li>
						<i data-tier={tier} aria-hidden="true"></i>
						<span class="n">{stats.tiers[tier]}</span>
						{TIER_NAME[tier]}
					</li>
				{/each}
			</ul>
		</div>

		<div class="own">
			<div class="own-head">
				<h2>On servers of their own</h2>
				<a class="link" href={resolve('/directory/hosts')}>See the {hosts} hosts</a>
			</div>
			<ul class="meters">
				{#each meters as meter (meter.key)}
					<li title={meter.title} data-context={meter.context ? '' : undefined}>
						<span class="name">{meter.name}</span>
						<span class="track" aria-hidden="true">
							<i style:width="{meter.share * 100}%"></i>
						</span>
						<span class="value mono">{percent(meter.share)}</span>
					</li>
				{/each}
			</ul>
		</div>
	</div>

	<div class="place">
		<div class="map"><ClusterMap {directory} {lit} {community} /></div>
		<div class="legend">
			<span class="legend-name">Communities</span>
			<div class="seg" role="group" aria-label="Community, as drawn on the map">
				{#each stats.communities as c (c.name)}
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={letter === c.name}
						title="Community {c.name}: only the accounts in it"
						style:--c={communityColor(directory, c.name)}
						onclick={() => onpick(letter === c.name ? '' : c.name)}
					>
						<i aria-hidden="true"></i>{c.name}
						<span class="n mono">{c.size}</span>
					</button>
				{/each}
			</div>
			<a class="link to-map" href={resolve('/map')}>Open the Map</a>
		</div>
	</div>
</section>

<style>
	/*
	 * Two columns, the figures and the map, side by side in a wide window. On
	 * a phone the map is small beside the count, with its key across the card
	 * under them, and the figures after that (see the end).
	 */
	.hero {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
		gap: calc(var(--u) * 3) calc(var(--u) * 5);
		align-items: start;
	}

	.figures {
		display: grid;
		gap: calc(var(--u) * 2.5);
		min-width: 0;
	}

	.total {
		display: grid;
		gap: 2px;
	}

	/* The one large figure. Proportional figures, so a number this size doesn't look loose. */
	.figure {
		margin: 0;
		font-size: clamp(3rem, 6vw, 4rem);
		line-height: 1;
		color: var(--text-primary);
		font-variant-numeric: proportional-nums;
	}

	.caption {
		max-width: 34ch;
		margin: 0;
		color: var(--text-secondary);
	}

	/* The two labels, in the room's ink: solid for simcluster, an outline for simfriends. */
	.bar {
		display: flex;
		gap: 2px;
		height: 10px;
	}

	.bar i {
		flex-basis: 0;
		border-radius: 999px;
	}

	.bar i[data-tier='simcluster'],
	.key i[data-tier='simcluster'] {
		background: var(--room);
	}

	.bar i[data-tier='simfriends'],
	.key i[data-tier='simfriends'] {
		background: color-mix(in srgb, var(--room) 18%, var(--bg-elevated));
		box-shadow: inset 0 0 0 1.5px var(--room);
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		align-items: center;
		margin: 10px 0 0;
		padding: 0;
		font-size: 0.94rem;
		list-style: none;
	}

	.key li {
		display: inline-flex;
		gap: 6px;
		align-items: center;
	}

	.key i {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}

	.key .n {
		font-weight: 700;
	}

	.own {
		display: grid;
		gap: 8px;
	}

	.own-head {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		align-items: baseline;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		font-size: 0.94rem;
		font-weight: 700;
	}

	.own-head .link {
		font-size: 0.86rem;
	}

	/* One row to a share: its name, a bar against the whole, and the figure, the bars lined up. */
	.meters {
		display: grid;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.meters li {
		display: grid;
		grid-template-columns: 8.5em minmax(0, 1fr) 3.5em;
		gap: 12px;
		align-items: center;
		font-size: 0.9rem;
	}

	.track {
		height: 8px;
		overflow: hidden;
		background: color-mix(in srgb, var(--room) 14%, var(--bg-elevated));
		border-radius: 999px;
	}

	.track i {
		display: block;
		min-width: 3px;
		height: 100%;
		background: var(--room);
		border-radius: 999px;
	}

	/* The whole network is there to measure against, so it is drawn in grey. */
	[data-context] .track {
		background: color-mix(in srgb, var(--text-tertiary) 16%, var(--bg-elevated));
	}

	[data-context] .track i {
		background: var(--text-tertiary);
	}

	[data-context] .name {
		color: var(--text-secondary);
	}

	.value {
		font-size: calc(0.86rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.place {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.map-bone {
		aspect-ratio: 1024 / 647;
	}

	.map-bone .bone {
		--bone-w: 100%;
		--bone-h: 100%;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
	}

	.legend-name {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	.seg {
		display: flex;
		gap: 4px;
	}

	.seg .btn {
		gap: 6px;
	}

	.seg i {
		width: 9px;
		height: 9px;
		background: var(--c);
		border-radius: 50%;
	}

	.n.mono {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.btn[aria-pressed='true'] .n {
		color: inherit;
	}

	.to-map {
		margin-left: auto;
		font-size: 0.86rem;
	}

	.link {
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	@media (max-width: 860px) {
		.hero {
			grid-template-columns: minmax(0, 1fr) 40%;
			grid-template-areas:
				'total map'
				'legend legend'
				'split split'
				'own own';
			gap: calc(var(--u) * 2.5) calc(var(--u) * 2);
		}

		.figures,
		.place {
			display: contents;
		}

		.total {
			grid-area: total;
			align-self: center;
		}

		.map {
			grid-area: map;
			align-self: center;
		}

		.legend {
			grid-area: legend;
		}

		.split {
			grid-area: split;
		}

		.own {
			grid-area: own;
		}

		/* While the list is read: the figures' bones one under another, and no map yet. */
		.waiting {
			grid-template-columns: minmax(0, 1fr);
			grid-template-areas: none;
		}

		.waiting .figures {
			display: grid;
		}

		.waiting .place {
			display: none;
		}
	}

	@media (max-width: 760px) {
		.figure {
			font-size: 3rem;
		}

		.caption {
			font-size: 0.9rem;
			line-height: 1.35;
		}

		.legend-name {
			display: none;
		}

		/* The dock goes to the Map from anywhere, so the card keeps its room for the key. */
		.to-map {
			display: none;
		}

		.meters li {
			grid-template-columns: 7.5em minmax(0, 1fr) 3.2em;
		}

		.seg {
			flex: 1 1 100%;
		}

		.seg .btn {
			flex: 1 1 0;
		}
	}
</style>
