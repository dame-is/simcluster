<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { gate } from '#lib/atproto/access.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { seek } from '#lib/floor/seek.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import PresencePop from '#lib/settings/PresencePop.svelte';
	import { subColor, subOn, type Room, type Subroom } from '#lib/rooms.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Disc from './Disc.svelte';
	import { here as placeHere } from './here.svelte.ts';
	import Locked from './Locked.svelte';
	import { moved, pop } from './motion.ts';
	import Roll from './Roll.svelte';
	import RoomNotice from './RoomNotice.svelte';
	import Skeleton from './Skeleton.svelte';
	import { travelling } from './travel.ts';

	/**
	 * A room's page: the room's name in its colour, who is in it (your own
	 * disc among them opens who sees where you are), and the room itself on
	 * ruled paper. The sheet's width is a whole number of cells and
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
	 * The way out of the room is not here: it is among the site's tools, in
	 * the same corner on every page (src/lib/ui/Header.svelte). They float
	 * over the top of the paper, which runs up under them to the top of the
	 * window.
	 *
	 * The way back to the room's front page is here as well, once something
	 * inside the room is open (a thread, a game, an account's page): an arrow
	 * comes in before the name, and the name is the way. On a phone the
	 * tools are a dock at the foot of the screen with no room to say where
	 * up goes, so the name at the head of the page is where to see that this
	 * is a level down, and to tap to go back up. A room inside a room, at its
	 * own front page, has the room it is in named before it instead, with
	 * the arrow, since its own name would lead nowhere new.
	 *
	 * A room inside a room (`sub`) has its own name, line and colour, and
	 * lets in whoever its room lets in.
	 *
	 * A room that has just been walked into sets itself down: the rule under
	 * its name is drawn from the left, and its cards come up in turn, the
	 * first six of them. It does this once, as it arrives, so what turns up
	 * later (the room's own things, where bones stood) is not set down again.
	 * Going in and out of something the room holds does not do it at all: the
	 * room is already there.
	 *
	 * Someone who came here from the minimap or the overview to find a person
	 * sees that person's disc ringed for a moment (src/lib/floor/seek.svelte.ts).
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
	/**
	 * One level up from the page, when that is still in the room: its front
	 * page, or the room a room inside it is in. Null on the room's own front
	 * page, where up is Home, which is the site's tools' to offer.
	 */
	const up = $derived.by(() => {
		const place = placeHere();
		if (!place.up || place.up.href === '/' || place.room?.id !== room.id) return null;
		return place.up;
	});
	/** Whether up is this name's own front page, so the name is the way there. */
	const upByName = $derived(up?.href === (sub?.path ?? room.path));
	const door = $derived(gate(room));
	const name = $derived(sub?.name ?? room.name);
	const blurb = $derived(sub?.blurb ?? room.blurb);
	/** What is being found out, in words, while it is. */
	const finding = $derived(
		door.kind === 'checking' ? door.text : door.kind === 'opening' ? 'Opening the rooms…' : null
	);

	/** How long a room has to set itself down: the last card's wait, and its coming up. */
	const SETTING = 640;
	const came = travelling();
	let arriving = $state(came !== 'deeper' && came !== 'shallower');
	$effect(() => {
		const timer = setTimeout(() => (arriving = false), SETTING);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head>
	<title>{title} · {SITE_NAME}</title>
	<meta name="description" content={blurb} />
</svelte:head>

<div
	class="room"
	data-arriving={arriving ? '' : undefined}
	style:--room={sub ? subColor(sub) : room.color}
	style:--on-room={sub ? subOn(sub) : room.on}
>
	<div class="paper">
		<div class="sheet">
			<header class="bar">
				<div class="name" data-up={up && upByName ? '' : undefined}>
					{#if up}
						<!-- With the name, the whole of it is the link (its ::after is stretched over it). -->
						<a class="up" data-crumb={upByName ? undefined : ''} href={resolve(up.href)}>
							<svg viewBox="0 0 16 16" aria-hidden="true">
								<path
									d="M13 8H4m3.5-3.5L4 8l3.5 3.5"
									fill="none"
									stroke="currentColor"
									stroke-width="1.6"
								/>
							</svg>
							<span class={{ 'sr-only': upByName }}>
								<span class="sr-only">Up to </span>{up.label}
							</span>
						</a>
					{/if}
					<i class="swatch" aria-hidden="true"></i>
					<h1 class="display">{name}</h1>
				</div>
				<p class="blurb">{blurb}</p>
				{#if here.length}
					<div class="here" title="{count(here.length, 'person', 'people')} here now">
						<!-- The discs part for someone who comes in, and close up behind someone who leaves. -->
						{#each here.slice(0, 6) as person (person.key)}
							<span
								class="one"
								data-sought={seek.did === person.did || undefined}
								animate:moved
								in:pop={{ delay: 60 }}
								out:pop
							>
								{#if person.you}
									<PresencePop><Disc {person} size={26} /></PresencePop>
								{:else}
									<Disc {person} size={26} />
								{/if}
							</span>
						{/each}
						{#if here.length > 6}
							<span class="more">+<Roll value={here.length - 6} /></span>
						{/if}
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
	/* The whole window: the page is pulled up under the strip the site's tools stand in. */
	.room {
		container-type: inline-size;
		min-height: 100dvh;
		margin-top: calc(var(--bar-h) * -1);
	}

	.paper {
		/* As many whole cells as fit, up to 28. */
		--w: round(down, min(100cqw - 2 * var(--page-edge), var(--cell) * 28), var(--cell));
		/* Where the sheet starts: under the site's tools, and under a phone's status bar. */
		--head: calc(var(--bar-h) + var(--inset-top));
		min-height: 100dvh;
		padding-top: var(--head);
		padding-bottom: calc(var(--cell) * 2 + var(--dock-space));
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: var(--cell) var(--cell);
		background-position: calc((100cqw - var(--w)) / 2) calc(var(--head) - 1px);
	}

	.sheet {
		width: var(--w);
		margin-inline: auto;
	}

	.bar {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0 20px;
		height: calc(var(--cell) * 2);
		/* The rule's place. The rule itself is drawn over it, so that it can be drawn from one end. */
		border-bottom: 2px solid transparent;
	}

	.bar::after {
		position: absolute;
		inset: auto 0 -2px 0;
		height: 2px;
		content: '';
		background: var(--room);
		transform-origin: 0 50%;
	}

	/* Arriving: the name is there, the rule is drawn under it, and the cards come up after. */
	.room[data-arriving] .bar > * {
		animation: appear var(--motion-quick) var(--ease-soft) both;
	}

	.room[data-arriving] .bar::after {
		animation: rule var(--motion-travel) var(--ease-move) both;
	}

	.room[data-arriving] .body :global(.card) {
		animation: set-down var(--motion-panel) var(--ease-soft) both;
		animation-delay: 110ms;
	}

	.room[data-arriving] .body :global(.card:nth-child(2)) {
		animation-delay: 155ms;
	}

	.room[data-arriving] .body :global(.card:nth-child(3)) {
		animation-delay: 200ms;
	}

	.room[data-arriving] .body :global(.card:nth-child(4)) {
		animation-delay: 245ms;
	}

	.room[data-arriving] .body :global(.card:nth-child(5)) {
		animation-delay: 290ms;
	}

	.room[data-arriving] .body :global(.card:nth-child(n + 6)) {
		animation-delay: 335ms;
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	@keyframes rule {
		from {
			transform: scaleX(0);
		}
	}

	@keyframes set-down {
		from {
			opacity: 0;
			translate: 0 10px;
		}
	}

	.name {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
	}

	/*
	 * The way up. Beside the name it is the arrow alone, and the name is
	 * part of it: the link is stretched over both, so tapping anywhere on
	 * the name goes up. Before a room inside a room it is a small link of its
	 * own, naming the room it goes to.
	 */
	.up {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 6px;
		margin-right: -4px;
		color: var(--text-secondary);
		text-decoration: none;
		transition: color var(--motion-quick) var(--ease-soft);
	}

	.up svg {
		flex: none;
		width: 22px;
		height: 22px;
	}

	.name[data-up] .up::after {
		position: absolute;
		inset: -6px -8px;
		content: '';
		border-radius: var(--radius-control);
	}

	.name[data-up] .up:focus-visible {
		outline: none;
	}

	.name[data-up] .up:focus-visible::after {
		outline: 2px solid var(--text-accent);
		outline-offset: 0;
	}

	.up[data-crumb] {
		margin-right: 4px;
		font-weight: 600;
		white-space: nowrap;
	}

	.up[data-crumb] svg {
		width: 16px;
		height: 16px;
	}

	@media (hover: hover) {
		.up:hover,
		.name[data-up]:hover .up {
			color: var(--text-primary);
		}

		.name[data-up]:hover h1 {
			text-decoration: underline;
			text-decoration-thickness: 2px;
			text-underline-offset: 4px;
		}
	}

	h1 {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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

	.one {
		display: inline-flex;
		border-radius: 50%;
	}

	/* The one who was looked for: ringed in the room's ink, with a ripple going out from it a few times. */
	.one[data-sought] {
		box-shadow:
			0 0 0 2px var(--bg-primary),
			0 0 0 4px var(--room);
		animation: sought 1s var(--ease-soft) 3;
	}

	@keyframes sought {
		from {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 4px var(--room),
				0 0 0 4px color-mix(in srgb, var(--room) 60%, transparent);
		}

		to {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 4px var(--room),
				0 0 0 14px transparent;
		}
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

		.up svg {
			width: 20px;
			height: 20px;
		}

		h1 {
			font-size: 1.6rem;
		}

		.body {
			padding-top: calc(var(--cell) / 2);
		}
	}
</style>
