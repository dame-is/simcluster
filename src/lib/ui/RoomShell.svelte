<script lang="ts">
	import type { Snippet } from 'svelte';
	import { gate } from '#lib/atproto/access.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { subColor, subOn, type Room, type Subroom } from '#lib/rooms.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Disc from './Disc.svelte';
	import Locked from './Locked.svelte';
	import RoomNotice from './RoomNotice.svelte';
	import Skeleton from './Skeleton.svelte';

	/**
	 * A room's page: the room's name in its colour, who is in it, and the room
	 * itself on ruled paper. The sheet's width is a whole number of cells and
	 * the paper's lines start at its left edge, so anything laid out in cells
	 * sits on the lines. Someone the room does not let in gets its name and
	 * what would let them in, and nothing of the room.
	 *
	 * While the site is still finding out whether to let someone in (picking
	 * up their sign-in, asking the group, reading the rooms for the first
	 * time), the room shows its `bones`: its own layout with nothing in it
	 * yet. Whichever way that comes out, the room or what would open it fades
	 * in where the bones stood.
	 *
	 * The way out of the room is not here: it is in the site's bar, in the
	 * same place on every page (src/lib/ui/Header.svelte).
	 *
	 * A room inside a room (`sub`) has its own name, line and colour, and
	 * lets in whoever its room lets in.
	 */
	let {
		room,
		sub,
		title = sub?.name ?? room.name,
		bones: standin,
		children
	}: {
		room: Room;
		sub?: Subroom;
		title?: string;
		/** What stands in for the room while it is not yet known whether to open it. */
		bones?: Snippet;
		children?: Snippet;
	} = $props();

	const here = $derived(presence.in(room.id));
	const door = $derived(gate(room));
	const name = $derived(sub?.name ?? room.name);
	const blurb = $derived(sub?.blurb ?? room.blurb);
	/** What is being found out, in words, while it is. */
	const finding = $derived(
		door.kind === 'checking' ? door.text : door.kind === 'opening' ? 'Opening the rooms…' : null
	);
</script>

<svelte:head>
	<title>{title} · {SITE_NAME}</title>
	<meta name="description" content={blurb} />
</svelte:head>

<div
	class="room"
	style:--room={sub ? subColor(sub) : room.color}
	style:--on-room={sub ? subOn(sub) : room.on}
>
	<div class="paper">
		<div class="sheet">
			<header class="bar">
				<div class="name">
					<i class="swatch" aria-hidden="true"></i>
					<h1 class="display">{name}</h1>
				</div>
				<p class="blurb">{blurb}</p>
				{#if here.length}
					<div class="here" title="{count(here.length, 'person', 'people')} here now">
						{#each here.slice(0, 6) as person (person.key)}
							<Disc {person} size={26} />
						{/each}
						{#if here.length > 6}<span class="more">+{here.length - 6}</span>{/if}
						<span class="sr-only">{count(here.length, 'person', 'people')} here now</span>
					</div>
				{/if}
			</header>
			<Skeleton ready={finding === null} label={finding ?? ''}>
				{#snippet bones()}
					<div class="body">
						{#if standin}
							{@render standin()}
						{:else}
							<div class="plain">
								<i class="bone" style:--bone-w="38%"></i>
								<i class="bone"></i>
								<i class="bone" style:--bone-w="86%"></i>
								<i class="bone" style:--bone-w="62%"></i>
							</div>
						{/if}
					</div>
				{/snippet}
				{#if door.kind === 'open'}
					{#if room.keeps}<RoomNotice />{/if}
					<div class="body">
						{@render children?.()}
					</div>
				{:else if door.kind !== 'checking' && door.kind !== 'opening'}
					<Locked {room} gate={door} />
				{/if}
			</Skeleton>
		</div>
	</div>
</div>

<style>
	.room {
		container-type: inline-size;
		min-height: calc(100dvh - var(--bar-h));
	}

	.paper {
		/* As many whole cells as fit, up to 28. */
		--w: round(down, min(100cqw - 2 * var(--page-edge), var(--cell) * 28), var(--cell));
		min-height: calc(100dvh - var(--bar-h));
		padding-top: var(--inset-top);
		padding-bottom: calc(var(--cell) * 2 + var(--dock-space));
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: var(--cell) var(--cell);
		background-position: calc((100cqw - var(--w)) / 2) calc(var(--inset-top) - 1px);
	}

	.sheet {
		width: var(--w);
		margin-inline: auto;
	}

	.bar {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0 20px;
		height: calc(var(--cell) * 2);
		border-bottom: 2px solid var(--room);
	}

	.name {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.swatch {
		width: 18px;
		height: 18px;
		background: var(--room);
		border-radius: min(4px, var(--radius-control));
	}

	h1 {
		font-size: 1.9rem;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.blurb {
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.here {
		grid-column: 3;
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

	/* A room that has not said what it looks like: a few lines. */
	.plain {
		max-width: calc(var(--cell) * 14);
	}

	/* A phone: the name heads the screen, as a title does in an app, and the room starts close under it. */
	@media (max-width: 760px) {
		.paper {
			--w: calc(100cqw - 2 * var(--page-edge));
			padding-bottom: calc(var(--cell) / 2 + var(--dock-space));
		}

		.bar {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 0 12px;
			height: calc(var(--cell) * 1.5);
		}

		.here {
			grid-column: 2;
		}

		.blurb {
			display: none;
		}

		.swatch {
			width: 16px;
			height: 16px;
		}

		h1 {
			font-size: 1.6rem;
		}

		.body {
			padding-top: calc(var(--cell) / 2);
		}
	}
</style>
