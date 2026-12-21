<script lang="ts">
	import type { Room } from '#lib/rooms.ts';

	/**
	 * How far round the rooms someone has got, as a bar: a piece for each
	 * room in the tour's order, filled in the room's own ink once they have
	 * gone into it and left as an outline in that ink until then. A piece
	 * fills from the left as its room is ticked off.
	 *
	 * It says nothing to a screen reader: whatever it stands in says the
	 * count in words.
	 */
	let {
		rooms,
		size = 'large'
	}: {
		rooms: { room: Room; seen: boolean }[];
		/** Small for the button among the site's tools, large for the card. */
		size?: 'small' | 'large';
	} = $props();
</script>

<span class="bar" data-size={size} aria-hidden="true">
	{#each rooms as { room, seen } (room.id)}
		<i data-seen={seen || undefined} style:--room={room.color} title={room.name}></i>
	{/each}
</span>

<style>
	.bar {
		--h: 10px;
		--gap: 3px;
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		gap: var(--gap);
		width: 100%;
		height: var(--h);
	}

	.bar[data-size='small'] {
		--h: 12px;
		--gap: 2px;
		width: calc(13 * 6px + 12 * 2px);
	}

	i {
		position: relative;
		overflow: hidden;
		border-radius: min(2px, var(--radius-control));
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--room) 55%, var(--border-medium));
	}

	/* The room's ink, laid in from the left as it is ticked off. */
	i::after {
		position: absolute;
		inset: 0;
		content: '';
		background: var(--room);
		transform: scaleX(0);
		transform-origin: left;
		transition: transform var(--motion-panel) var(--ease-soft);
	}

	i[data-seen]::after {
		transform: none;
	}

	.bar[data-size='large'] i {
		border-radius: min(3px, var(--radius-control));
	}
</style>
