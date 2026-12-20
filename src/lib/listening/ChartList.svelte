<script lang="ts">
	import Avatar from '#lib/directory/Avatar.svelte';
	import { profiles, shown } from '#lib/directory/profiles.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { Members } from '#lib/landmarks/directory.ts';
	import Art from './Art.svelte';
	import { bridged, wantBridges } from './bridge.svelte.ts';
	import {
		albumLinks,
		appleFor,
		artistLinks,
		coverCandidates,
		spotifyFor,
		type Out
	} from './links.ts';
	import OutLinks from './OutLinks.svelte';
	import type { Row } from './plays.ts';

	/**
	 * One of the charts: tracks, artists or albums, most played first, each
	 * with its cover, how many plays, who played it and where to hear it. A
	 * track links to itself where that is known; an album or an artist is a
	 * search on each service, since no record says where their pages are.
	 */
	let {
		rows,
		kind,
		members,
		first = 10,
		label
	}: {
		rows: readonly Row[];
		kind: 'track' | 'artist' | 'album';
		members?: Members;
		/** How many to show before "Show more". */
		first?: number;
		/** What the list is, for a screen reader. */
		label: string;
	} = $props();

	let more = $state(false);
	const listed = $derived(more ? rows.slice(0, 50) : rows.slice(0, first));
	const top = $derived(rows[0]?.plays ?? 1);

	$effect(() => {
		if (kind === 'track')
			wantBridges(
				listed.filter((r) => !r.example.spotify || !r.example.apple).map((r) => r.example.isrc)
			);
		else wantBridges(listed.filter((r) => !r.example.art).map((r) => r.example.isrc));
	});

	function links(row: Row): { spotify: Out; apple: Out } {
		if (kind === 'track') {
			const known = row.example.isrc ? bridged.get(row.example.isrc) : undefined;
			return { spotify: spotifyFor(row.example, known), apple: appleFor(row.example, known) };
		}
		const search = kind === 'album' ? albumLinks(row.name, row.by) : artistLinks(row.name);
		return {
			spotify: { url: search.spotify, exact: false },
			apple: { url: search.apple, exact: false }
		};
	}

	const nameOf = (did: string) => {
		const p = shown(profiles.get(did));
		return p?.displayName?.trim() || p?.handle || members?.get(did)?.handle || did;
	};
</script>

<ol class="chart" aria-label={label}>
	{#each listed as row, i (row.key)}
		{const known = $derived(row.example.isrc ? bridged.get(row.example.isrc) : undefined)}
		{const what = $derived(row.by ? `${row.name} by ${row.by}` : row.name)}
		{const out = $derived(links(row))}
		<li>
			<span class="rank mono">{i + 1}</span>
			<Art candidates={coverCandidates(row.example, known)} size={40} />
			<div class="name">
				<p class="title">{row.name}</p>
				{#if row.by}<p class="by small">{row.by}</p>{/if}
				<div class="foot">
					<span class="plays" title={count(row.plays, 'play')}>
						<i class="bar" style:width="{(row.plays / top) * 100}%" aria-hidden="true"></i>
						<span class="mono">{count(row.plays, 'play')}</span>
					</span>
					<span class="who" title={row.listeners.map(nameOf).join(', ')}>
						{#each row.listeners.slice(0, 3) as did (did)}
							{const p = $derived(shown(profiles.get(did)))}
							<Avatar {did} name={nameOf(did)} src={p?.avatar} size={18} />
						{/each}
						{#if row.listeners.length > 3}
							<span class="mono more">+{row.listeners.length - 3}</span>
						{/if}
						<span class="sr-only">
							Played by {row.listeners.slice(0, 5).map(nameOf).join(', ')}{row.listeners.length > 5
								? ` and ${row.listeners.length - 5} more`
								: ''}
						</span>
					</span>
				</div>
			</div>
			<div class="links"><OutLinks spotify={out.spotify} apple={out.apple} {what} /></div>
		</li>
	{/each}
</ol>
{#if rows.length > first}
	<button class="btn" data-size="small" type="button" onclick={() => (more = !more)}>
		{more ? 'Show fewer' : `Show ${Math.min(50, rows.length) - first} more`}
	</button>
{/if}

<style>
	.chart {
		display: grid;
	}

	li {
		display: grid;
		grid-template-columns: 1.6em auto minmax(0, 1fr) auto;
		gap: 4px 12px;
		align-items: center;
		padding: 8px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.rank {
		align-self: start;
		padding-top: 2px;
		color: var(--text-tertiary);
		text-align: right;
	}

	.name {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.title,
	.by {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title {
		font-weight: 650;
	}

	.by {
		color: var(--text-secondary);
	}

	.foot {
		display: flex;
		gap: 12px;
		align-items: center;
		margin-top: 4px;
	}

	.plays {
		position: relative;
		display: inline-flex;
		align-items: center;
		width: calc(var(--cell) * 2.6);
		min-height: 18px;
		padding-left: 6px;
		font-size: calc(0.8rem);
		color: var(--text-primary);
	}

	.bar {
		position: absolute;
		inset: 0 auto 0 0;
		min-width: 3px;
		background: color-mix(in srgb, var(--room) 26%, transparent);
		border-left: 3px solid var(--room);
		border-radius: 0 2px 2px 0;
	}

	.plays .mono {
		position: relative;
	}

	.who {
		display: inline-flex;
		align-items: center;
	}

	.who :global(> *:not(:first-child):not(.sr-only)) {
		margin-left: -5px;
	}

	.who :global(> *) {
		box-shadow: 0 0 0 2px var(--behind, var(--bg-primary));
		border-radius: 50%;
	}

	.more {
		margin-left: 6px !important;
		box-shadow: none !important;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	button {
		justify-self: start;
		margin-top: 8px;
	}

	@media (max-width: 760px) {
		li {
			grid-template-columns: 1.4em auto minmax(0, 1fr);
		}

		.links {
			grid-column: 3;
		}
	}
</style>
