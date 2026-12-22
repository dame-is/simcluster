<script lang="ts">
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import PresenceFold from '#lib/settings/PresenceFold.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import AroundRows from './AroundRows.svelte';
	import Minimap from './Minimap.svelte';

	/**
	 * Who is around and where, at the head of the sheet a phone's dock opens
	 * (src/lib/ui/Header.svelte): how many, the minimap, everyone else by name
	 * with where they are, you, folded into one row
	 * (src/lib/settings/PresenceFold.svelte), and how many in the cluster are
	 * active now (ActiveNow.svelte). A phone has no corner for the minimap
	 * (MinimapCorner.svelte) and its floor is too big to see at once, so this
	 * is where a member on a phone sees who is where, and the map is how they
	 * go to a room: the list of places under it in the sheet is folded away.
	 * Only a member is shown who is around, so only a member has this.
	 *
	 * It is laid out to stand among the sheet's rows. The map runs from one
	 * side of it to the other, its outermost rooms ending where a row's own
	 * box ends, and what is written is set in from there by as much as a row
	 * sets its words in, so the words line up down the sheet as the boxes do.
	 *
	 * Pressing a room, the mark in the middle or the cluster's count goes
	 * there, and `onjump` is called first, to put the sheet away. What
	 * pressing a name does is for the sheet to say (`onperson`).
	 */
	let {
		people,
		onperson,
		onjump,
		all = $bindable(false),
		mine = $bindable(false)
	}: {
		people: Person[];
		onperson: (person: Person) => void;
		onjump?: () => void;
		/** Whether the rest of a long list is unfolded, and your own row. The sheet folds both as it is put away. */
		all?: boolean;
		mine?: boolean;
	} = $props();

	const uid = $props.id();
	/** Whoever a name in the list is pointing out on the map. */
	let lit = $state<string | null>(null);
</script>

<section class="whereabouts" aria-labelledby="{uid}-title">
	<h3 id="{uid}-title">
		<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
		{#if presence.known}<Roll value={people.length} /> around{:else}Looking around…{/if}
	</h3>
	<div class="map">
		<Minimap {people} here={presence.place} {lit} flush {onjump} />
	</div>
	<div class="rows">
		<AroundRows {people} {onperson} bind:lit bind:all />
		<PresenceFold bind:open={mine} />
	</div>
	<div class="cluster">
		<ActiveNow {onjump} />
	</div>
</section>

<style>
	/* How far a row sets its words in from the edge of its box: the map's caption and the heading keep to it. */
	.whereabouts {
		--row-inset: 8px;
		display: grid;
		gap: 6px;
	}

	h3 {
		display: flex;
		align-items: center;
		gap: 7px;
		margin: 4px var(--row-inset) 0;
	}

	.live {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.map {
		--map-inset: var(--row-inset);
		padding-top: 2px;
	}

	.rows {
		display: grid;
		gap: 1px;
	}

	/* Set off from the people above it, as it is in the other lists of who is around. */
	.cluster {
		padding-top: 4px;
		border-top: var(--edge) solid var(--border-subtle);
	}
</style>
