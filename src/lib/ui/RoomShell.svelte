<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { gate } from '#lib/atproto/access.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { Room } from '#lib/rooms.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Disc from './Disc.svelte';
	import Locked from './Locked.svelte';
	import RoomNotice from './RoomNotice.svelte';

	/**
	 * A room's page: the way back to the floor, the room's name in its colour,
	 * who is in it, and the room itself on ruled paper. The sheet's width is a
	 * whole number of cells and the paper's lines start at its left edge, so
	 * anything laid out in cells sits on the lines. Someone the room does not
	 * let in gets its name and what would let them in, and nothing of the room.
	 */
	let {
		room,
		title = room.name,
		children
	}: { room: Room; title?: string; children?: Snippet } = $props();

	const here = $derived(presence.in(room.id));
	const door = $derived(gate(room));
</script>

<svelte:head>
	<title>{title} · {SITE_NAME}</title>
	<meta name="description" content={room.blurb} />
</svelte:head>

<div class="room" style:--room={room.color} style:--on-room={room.on}>
	<div class="paper">
		<div class="sheet">
			<div class="bar">
				<a class="back" href={resolve('/')}>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d="M13 8H4m3.5-3.5L4 8l3.5 3.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/>
					</svg>
					The floor
				</a>
				<div class="name">
					<i class="swatch" aria-hidden="true"></i>
					<h1 class="display">{room.name}</h1>
				</div>
				<p class="blurb">{room.blurb}</p>
				<div class="here" title="{count(here.length, 'person', 'people')} here now">
					{#each here.slice(0, 6) as person (person.key)}
						<Disc {person} size={26} />
					{/each}
					{#if here.length > 6}<span class="more">+{here.length - 6}</span>{/if}
					<span class="sr-only">{count(here.length, 'person', 'people')} here now</span>
				</div>
			</div>
			{#if door.kind === 'open'}
				{#if room.keeps}<RoomNotice />{/if}
				<div class="body">
					{@render children?.()}
				</div>
			{:else}
				<Locked {room} gate={door} />
			{/if}
		</div>
	</div>
</div>

<style>
	.room {
		container-type: inline-size;
		min-height: calc(100dvh - var(--header-h));
	}

	.paper {
		/* As many whole cells as fit, up to 28. */
		--w: round(down, min(100cqw - 2 * var(--page-edge), var(--cell) * 28), var(--cell));
		min-height: calc(100dvh - var(--header-h));
		padding-bottom: calc(var(--cell) * 2);
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: var(--cell) var(--cell);
		background-position: calc((100cqw - var(--w)) / 2) -1px;
	}

	.sheet {
		width: var(--w);
		margin-inline: auto;
	}

	.bar {
		display: grid;
		grid-template-columns: auto auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0 20px;
		height: calc(var(--cell) * 2);
		border-bottom: 2px solid var(--room);
	}

	.back {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 10px 0 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.back:hover {
		color: var(--text-primary);
		border-color: var(--border-strong);
	}

	.name {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.swatch {
		width: 18px;
		height: 18px;
		background: var(--room);
		border-radius: min(4px, var(--radius-control));
	}

	h1 {
		font-size: 1.8rem;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.blurb {
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.here {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.more {
		margin-left: 2px;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--text-secondary);
	}

	/* A room's page in the room's colour: what is switched on in it is the room's. */
	.room {
		--accent-soft: color-mix(in srgb, var(--room) 16%, var(--bg-elevated));
		--accent-soft-fg: var(--text-primary);
		--accent-soft-border: color-mix(in srgb, var(--room) 60%, var(--bg-elevated));
	}

	.body {
		padding-top: var(--cell);
	}

	@media (max-width: 760px) {
		.paper {
			--w: calc(100cqw - 2 * var(--page-edge));
			padding-bottom: var(--cell);
		}

		.bar {
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: 0 12px;
		}

		.blurb {
			display: none;
		}

		h1 {
			font-size: 1.5rem;
		}

		.body {
			padding-top: calc(var(--cell) / 2);
		}
	}
</style>
