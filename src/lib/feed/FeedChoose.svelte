<script lang="ts">
	import { communityColor } from '#lib/directory/load.ts';
	import { TIER_NAME } from '#lib/directory/members.ts';
	import { feed } from './feed.svelte.ts';
	import type { Replies } from './timeline.ts';

	/**
	 * What the feed shows: whose posts, by label or community, and which
	 * replies. Beside the feed in a wide window, on a sheet from the dock on a
	 * phone. `headed` gives each choice a heading, for the sheet.
	 */
	let { headed = false }: { headed?: boolean } = $props();

	const REPLIES: { id: Replies; name: string }[] = [
		{ id: 'cluster', name: 'Replies within the cluster' },
		{ id: 'all', name: 'All replies' },
		{ id: 'none', name: 'No replies' }
	];

	const tiers = (['simcluster', 'simfriends'] as const).map((id) => ({ id, name: TIER_NAME[id] }));
	const communities = $derived(feed.directory?.communities ?? []);
</script>

<div class="choose">
	{#if headed}<h3>Label</h3>{/if}
	<div class="seg" role="group" aria-label="Label">
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={feed.tier === 'all'}
			onclick={() => feed.choose({ tier: 'all' })}
		>
			Everyone
		</button>
		{#each tiers as t (t.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={feed.tier === t.id}
				onclick={() => feed.choose({ tier: t.id })}
			>
				{t.name}
			</button>
		{/each}
	</div>

	{#if feed.directory && communities.length > 1}
		{#if headed}<h3>Community, as drawn on the map</h3>{/if}
		<div class="seg" role="group" aria-label="Community">
			{#each communities as letter (letter)}
				<button
					class="btn letter"
					data-size="small"
					type="button"
					aria-pressed={feed.community === letter}
					aria-label="Community {letter}"
					title="Community {letter}, as drawn on the map"
					style:--c={communityColor(feed.directory, letter)}
					onclick={() => feed.choose({ community: feed.community === letter ? '' : letter })}
				>
					<i aria-hidden="true"></i>{letter}
				</button>
			{/each}
		</div>
	{/if}

	{#if headed}<h3>Replies</h3>{/if}
	<label>
		<span class="sr-only">Which replies</span>
		<select
			class="field"
			value={feed.replies}
			onchange={(event) => feed.choose({ replies: event.currentTarget.value as Replies })}
		>
			{#each REPLIES as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
		</select>
	</label>
</div>

<style>
	.choose {
		display: grid;
		gap: 10px;
	}

	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.letter {
		gap: 6px;
	}

	.letter i {
		width: 9px;
		height: 9px;
		background: var(--c);
		border-radius: 50%;
	}

	h3 {
		margin-top: 4px;
		font-size: 0.9rem;
	}
</style>
