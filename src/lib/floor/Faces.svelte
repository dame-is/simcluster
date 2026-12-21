<script lang="ts">
	import { resolve } from '$app/paths';
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { statusLine } from '#lib/data/status.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { pathOf, seek } from './seek.svelte.ts';

	/**
	 * Everyone else who is around, as discs that wrap, under a minimap.
	 * Pressing one goes to where they are, and they are looked for there
	 * (seek.svelte.ts). Pointing at one, or reaching it with Tab, sets `lit`,
	 * for the map above to point them out.
	 *
	 * How big each one is to press is --face (32px unless set): a phone's
	 * sheet sets it larger, for a thumb.
	 */
	let {
		people,
		size = 26,
		lit = $bindable(null),
		onjump
	}: {
		/** Everyone but you. */
		people: Person[];
		/** How big each disc is drawn. */
		size?: number;
		lit?: string | null;
		/** After a disc is pressed: to put away what it was in. */
		onjump?: () => void;
	} = $props();

	const whereIs = (place: string) => {
		const room = roomById(place);
		return room ? `in ${room.name}` : 'between rooms, on Home';
	};
</script>

<ul class="faces" aria-label="Go to where someone is">
	{#each people as person (person.key)}
		<li>
			<a
				class="face"
				href={resolve(pathOf(person.place))}
				aria-label="Go to {nameOf(person)}, {whereIs(person.place)}{person.status
					? `. ${statusLine(person.status)}`
					: ''}"
				onclick={() => {
					seek.find(person.did);
					onjump?.();
				}}
				onpointerenter={() => (lit = person.key)}
				onpointerleave={() => (lit = null)}
				onfocus={() => (lit = person.key)}
				onblur={() => (lit = null)}
			>
				<Disc {person} {size} />
			</a>
		</li>
	{/each}
</ul>

<style>
	/* They wrap: a few rows at most, then they scroll. */
	.faces {
		--face-box: var(--face, 32px);
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		max-height: calc(3 * (var(--face-box) + 4px) - 2px);
		margin: 0 -2px;
		padding: 2px;
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
	}

	.face {
		display: grid;
		place-items: center;
		width: var(--face-box);
		height: var(--face-box);
		text-decoration: none;
		border-radius: 50%;
		transition: transform var(--motion-quick) var(--ease-soft);
	}

	.face:hover,
	.face:focus-visible {
		transform: scale(1.1);
	}

	.face:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	@media (prefers-reduced-motion: reduce) {
		.face:hover,
		.face:focus-visible {
			transform: none;
		}
	}
</style>
