<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Person } from '#lib/data/presence.svelte.ts';
	import { CELL, type Cells, type Room } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';

	/**
	 * A room on the floor: a rectangle of cells in the room's colour, with its
	 * name, how many are in it, and their discs. Pressing it picks it; the
	 * arrow goes in.
	 */
	let {
		room,
		cells,
		people,
		picked,
		onpick,
		onenter
	}: {
		room: Room;
		cells: Cells;
		people: Person[];
		picked: boolean;
		onpick: () => void;
		onenter: () => void;
	} = $props();

	const status = $derived(people.length ? `${people.length} ${room.doing}` : 'Quiet');
	// As many discs as fit beside the arrow; the rest are a number.
	const room4 = $derived(Math.max(1, Math.floor((cells.w * CELL - 28 - 44) / 30)));
	const shown = $derived(people.length > room4 ? people.slice(0, room4 - 1) : people);
</script>

<div
	class="tile"
	data-picked={picked || undefined}
	style:left="{cells.x * CELL}px"
	style:top="{cells.y * CELL}px"
	style:width="{cells.w * CELL}px"
	style:height="{cells.h * CELL}px"
	style:--room={room.color}
	style:--on-room={room.on}
>
	<button
		class="face"
		type="button"
		aria-pressed={picked}
		aria-label="{room.name}. {status}. {picked
			? 'Press again to go in.'
			: 'Press for a closer look.'}"
		onclick={onpick}
	>
		<span class="name display">{room.name}</span>
		<span class="status mono">{status}</span>
	</button>
	<div class="who" aria-hidden="true">
		{#each shown as person (person.key)}
			<Disc {person} size={26} />
		{/each}
		{#if shown.length < people.length}
			<span class="more">+{people.length - shown.length}</span>
		{/if}
	</div>
	<a
		class="enter"
		href={resolve(room.path)}
		aria-label="Go into {room.name}"
		onclick={(event) => {
			event.preventDefault();
			onenter();
		}}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</a>
</div>

<style>
	.tile {
		position: absolute;
		container-type: size;
		--fill: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		background: var(--fill);
		border: 1.5px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-card);
		transition:
			background var(--motion-quick) var(--ease-soft),
			opacity var(--motion-panel) var(--ease-soft);
	}

	.tile:hover,
	.tile[data-picked] {
		background: color-mix(in srgb, var(--room) 8%, var(--fill));
	}

	.tile[data-picked] {
		outline: 2.5px solid var(--text-primary);
		outline-offset: 3px;
	}

	.face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		padding: 12px 14px;
		text-align: left;
		background: none;
		border: 0;
		border-radius: inherit;
		cursor: pointer;
	}

	.face:focus-visible {
		outline-offset: 4px;
	}

	.name {
		font-size: clamp(17px, 11.5cqw, 30px);
		line-height: 1.05;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.status {
		font-size: calc(14px * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
	}

	.who {
		position: absolute;
		left: 12px;
		bottom: 12px;
		display: flex;
		align-items: center;
		gap: 4px;
		pointer-events: none;
	}

	.more {
		margin-left: 2px;
		font-size: 12px;
		font-weight: 700;
		color: var(--text-secondary);
	}

	.enter {
		position: absolute;
		right: 10px;
		bottom: 10px;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		color: var(--bg-primary);
		background: var(--text-primary);
		border-radius: var(--radius-control);
	}

	.enter:hover {
		color: var(--on-room);
		background: var(--room);
	}
</style>
