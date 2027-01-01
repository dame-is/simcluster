<script lang="ts">
	import type { Snippet } from 'svelte';
	import { scrollY } from 'svelte/reactivity/window';
	import { resolve } from '$app/paths';
	import { gate, unfinished } from '#lib/atproto/access.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import HereNow from '#lib/floor/HereNow.svelte';
	import { isClosed, subColor, subOn, type Room, type Subroom } from '#lib/rooms.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import Roll from './Roll.svelte';
	import { here as placeHere } from './here.svelte.ts';
	import Locked from './Locked.svelte';
	import RoomNotice from './RoomNotice.svelte';
	import { present, SAYS } from './root.ts';
	import { display } from './screen.svelte.ts';
	import Skeleton from './Skeleton.svelte';
	import StillLoading from './StillLoading.svelte';
	import { travelling } from './travel.ts';
	import Underway from './Underway.svelte';
	import Wip from './Wip.svelte';

	/**
	 * A room's page: the room's name in its colour, who is in it
	 * (src/lib/floor/HereNow.svelte), and the room itself on ruled paper. The
	 * sheet's width is a whole number of cells and the paper's lines start at
	 * its left edge, so anything laid out in cells sits on the lines. Someone
	 * the room does not let in gets its name and what would let them in, and
	 * nothing of the room.
	 *
	 * While the site is still finding out whether to let someone in, the room
	 * shows its `bones`: its own layout with nothing in it yet. A room whose
	 * things are in a space of their own says so while that is read
	 * (`opening`), and the same bones stay up from the one wait into the other.
	 * Once it is open, a line under its name says so while what a few members
	 * wrote there is still on its way (`awaited`, StillLoading.svelte).
	 *
	 * A room can put something of its own beside its name on a phone, once it
	 * is open or opening (`beside`), where a wide window has the room's line
	 * about itself: the chat room's way to its channels stands there.
	 *
	 * The room's name is also the way up one level. A room inside a room
	 * (`sub`), at its own front page, has the room it is in named before it
	 * instead, since its own name would lead nowhere new. The name stays at the
	 * top of the window as the page scrolls, and what a room keeps in view as
	 * it scrolls stands below it (--room-top, src/app.css).
	 *
	 * Every room but the chat room has a Chat button, for anyone the rooms are
	 * open to: it opens the room's own channel over the room
	 * (src/lib/talk/ChannelPanel.svelte). A room inside a room talks in the
	 * channel of the room it is in.
	 *
	 * A room whose own things scroll in a box of their own can ask to fill the
	 * window on a phone (`fill`): the chat's log does, and the whiteboard. The
	 * page is then as tall as the window and the room takes what its name, the
	 * dock and any line under the name leave, so such a line makes the box
	 * shorter and never pushes the foot of the room under the dock.
	 *
	 * A room that has just been walked into sets itself down: the rule under
	 * its name is drawn, and its first cards come up in turn. It does this
	 * once, so that what turns up later, where bones stood, is not set down
	 * again, and not at all on the way in and out of something the room holds.
	 */
	let {
		room,
		sub,
		title = sub?.name ?? room.name,
		opening = null,
		awaited,
		fill,
		beside,
		bones: standin,
		children
	}: {
		room: Room;
		sub?: Subroom;
		title?: string;
		/** For a room with a space of its own: what is being opened, in words, and how far that has got, until it is. */
		opening?: { text: string; progress?: { done: number; of: number } | null } | null;
		/** For a room with a space of its own: with it open, how many members' things there are still on their way. */
		awaited?: number;
		/**
		 * On a phone, make the page exactly the window's height and give the room what is left of
		 * it. The number is the least the room can do with, in cells: in a window too short for
		 * that, the page is taller than the window and scrolls.
		 */
		fill?: number;
		/** On a phone, what stands beside the room's name, in the width the name leaves. */
		beside?: Snippet;
		/** What stands in for the room while it is not yet known whether to open it, or it is being opened. */
		bones?: Snippet;
		children?: Snippet;
	} = $props();

	const here = $derived(presence.in(room.id));
	/**
	 * One level up from the page. Null only for a page that borrows the frame
	 * from another room.
	 */
	const up = $derived.by(() => {
		const place = placeHere();
		return place.up && place.room?.id === room.id ? place.up : null;
	});
	/** Whether the name is the way up: everywhere but at the front of a room inside a room. */
	const upByName = $derived(!(sub && up?.href === room.path));
	const door = $derived(gate(room, sub));
	/** Whether the page has moved from its top, and so has paper behind the name. */
	const moved = $derived((scrollY.current ?? 0) > 0);
	/** Whether the room has a Chat button: not the chat room, which is all channels, or one that has closed. */
	const talks = $derived(room.id !== 'chat' && !isClosed(room) && talk.canTalk);
	const fresh = $derived(talks ? talk.unseen(room.id) : 0);
	const name = $derived(sub?.name ?? room.name);
	const blurb = $derived(sub?.blurb ?? room.blurb);
	/** What is being found out, in words, while it is. */
	const finding = $derived.by(() => {
		if (door.kind === 'checking') return { text: door.text };
		if (door.kind === 'opening') {
			return { text: 'Opening the rooms…', progress: store.shared?.progress };
		}
		return door.kind === 'open' ? opening : null;
	});

	/** Whether the room itself is on the page, or its bones, and not what would let someone in. */
	const inside = $derived(finding !== null || door.kind === 'open');
	/**
	 * Whether the room fills the window: only on a phone, where the dock stands over the foot of
	 * the page, and only the room itself or its bones. What a locked room says can be taller than
	 * the window, and scrolls with the page.
	 */
	const filling = $derived(!!fill && display.phone && inside);
	/** What the room puts beside its name, where it is drawn. */
	const own = $derived(display.phone && inside ? beside : undefined);

	const missing = $derived(awaited ?? (room.keeps ? (store.shared?.awaitedIn(room.id) ?? 0) : 0));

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
	data-fill={filling ? '' : undefined}
	style:--least={filling ? fill : undefined}
	style:--room={sub ? subColor(sub) : room.color}
	style:--on-room={sub ? subOn(sub) : room.on}
>
	<div class="paper">
		<div class="sheet">
			<header class="bar" data-moved={moved ? '' : undefined} {@attach () => present(SAYS.bar)}>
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
				{#if own}
					<div class="beside">{@render own()}</div>
				{/if}
				{#if here.length}
					<div class="here">
						<!-- Fewer where the room has something of its own beside its name, which needs the width. -->
						<HereNow {here} name={room.name} most={own ? 2 : 6} />
					</div>
				{/if}
				{#if talks}
					<div class="talk">
						<button
							class="btn talk-button"
							data-size="small"
							type="button"
							aria-expanded={talk.open}
							aria-controls={talk.open ? 'channel-panel' : undefined}
							title={talk.open ? 'Put the chat away' : `Talk in ${room.name}`}
							onclick={() => talk.toggle()}
						>
							<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
								<path
									d="M2.5 4.5A1.5 1.5 0 0 1 4 3h8a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 11H7.5l-3 2.5V11H4a1.5 1.5 0 0 1-1.5-1.5z"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linejoin="round"
								/>
							</svg>
							<span class="talk-name">Chat</span>
							<span class="sr-only"> in {room.name}</span>
							{#if fresh && !talk.open}
								<span class="fresh mono" aria-hidden="true">
									<Roll value={fresh > 99 ? '99+' : fresh} />
								</span>
								<span class="sr-only">, {fresh} new</span>
							{/if}
						</button>
					</div>
				{/if}
			</header>
			<Skeleton ready={finding === null} label={finding?.text ?? ''} fill={filling}>
				{#snippet bones()}
					<div class="inside">
						{#if finding}<Underway label={finding.text} progress={finding.progress} />{/if}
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
					</div>
				{/snippet}
				<div class="inside">
					{#if door.kind === 'open'}
						{#if room.keeps}<RoomNotice />{/if}
						<StillLoading of={missing} />
						<div class="body">
							{#if unfinished(room, sub)}
								<!-- Only an admin gets this far into a room still being built (src/lib/rooms.ts). -->
								<p class="building">
									<span class="badge mono"><Wip size={12} /> Under construction</span>
									<span class="small muted">
										Only admins can come in. Members see a sign that it isn’t open yet.
									</span>
								</p>
							{/if}
							{@render children?.()}
						</div>
					{:else if door.kind !== 'checking' && door.kind !== 'opening'}
						<Locked {room} {sub} gate={door} />
					{/if}
				</div>
			</Skeleton>
		</div>
	</div>
</div>

<style>
	/* The whole window: the page is pulled up under the strip the site's tools stand in. */
	.room {
		container-type: inline-size;
		min-height: var(--window-h);
		margin-top: calc(var(--bar-h) * -1);
	}

	.paper {
		/* As many whole cells as fit, up to 28. */
		--w: round(down, min(100cqw - 2 * var(--page-edge), var(--cell) * 28), var(--cell));
		/* Where the sheet starts: under the site's tools, and under a phone's status bar. */
		--head: calc(var(--bar-h) + var(--inset-top));
		min-height: var(--window-h);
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

	/* It stays at the top of the window, under the site's tools, over the room's own things. */
	.bar {
		position: sticky;
		top: calc(var(--bar-h) + var(--inset-top));
		z-index: 10;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 0 20px;
		height: var(--room-bar);
		/* The rule's place. The rule itself is drawn over it, so that it can be drawn from one end. */
		border-bottom: 2px solid transparent;
	}

	/*
	 * The paper behind it, from one edge of the window to the other (the room
	 * is the container that 100cqw measures), which fades in once the page has
	 * moved. The scroll is read by script (`moved`), not tied to it in CSS with
	 * a scroll timeline: Safari on an iPhone left the paper out that way.
	 */
	.bar::before {
		position: absolute;
		inset: 0 calc((100% - 100cqw) / 2) -2px;
		z-index: -1;
		content: '';
		background: var(--bg-primary);
		opacity: 0;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.bar[data-moved]::before {
		opacity: 1;
	}

	/*
	 * A link to a place on the page, or a field brought into view, stops clear
	 * of the name. The bar says it is there on the root (src/lib/ui/root.ts).
	 */
	:global(html[data-room-bar]) {
		scroll-padding-top: calc(var(--room-top) + 16px);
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
	 * Beside the name it is the arrow alone, and the link is stretched over
	 * both, so tapping anywhere on the name goes up. Before a room inside a
	 * room it is a small link of its own, naming the room it goes to.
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
	}

	.talk {
		grid-column: 4;
		display: flex;
		align-items: center;
	}

	/* Open, it is lit in the room's colour, as a button that is on. */
	.talk-button[aria-expanded='true'] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	/* How many lines in the room's channel are new: in the room's colour. */
	.fresh {
		min-width: 1.6em;
		margin-right: -2px;
		padding: 2px 5px;
		font-size: calc(0.8rem * var(--mono-scale));
		text-align: center;
		color: var(--on-room);
		background: var(--room);
		border-radius: var(--radius-pill);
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

	/* Over a room still being built, for the admins who can come in: the badge of the sign members see (Locked.svelte). */
	.building {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 12px;
		margin: 0 0 calc(var(--cell) / 2);
	}

	.badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 9px;
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 600;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) 12%, var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--room) 45%, var(--bg-elevated));
		border-radius: var(--radius-pill);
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

		/*
		 * Filling the window: the page is as tall as the window and no taller, and
		 * the room has what is left under its name and any line there, down to the
		 * dock. Where that is less than the room can do with (--least), as on a
		 * small phone held on its side, the page is taller and scrolls.
		 */
		.room[data-fill] .paper {
			display: flex;
			flex-direction: column;
			--foot: calc(var(--dock-space) + var(--dock-gap));
			height: var(--window-h);
			min-height: calc(var(--head) + var(--room-bar) + var(--cell) * var(--least) + var(--foot));
			padding-bottom: var(--foot);
		}

		.room[data-fill] .sheet,
		.room[data-fill] .body {
			display: flex;
			flex: 1;
			flex-direction: column;
			min-height: 0;
		}

		.room[data-fill] .inside {
			display: flex;
			flex-direction: column;
			height: 100%;
		}

		.bar {
			grid-template-columns: minmax(0, 1fr) auto auto;
			gap: 0 12px;
		}

		.here {
			grid-column: 2;
		}

		.talk {
			grid-column: 3;
		}

		/* With something beside the name, the name is as wide as it is and that has the rest, as the room's line has in a wide window. */
		.bar:has(> .beside) {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
		}

		.beside {
			grid-column: 2;
			display: flex;
			align-items: center;
			min-width: 0;
		}

		.bar:has(> .beside) .here {
			grid-column: 3;
		}

		.bar:has(> .beside) .talk {
			grid-column: 4;
		}

		/*
		 * A narrow phone has no room for all of it. The name gives up its swatch first, being in
		 * the room's colour itself, and on the narrowest who is here gives way: the dock's count
		 * of who is around still opens them.
		 */
		@media (max-width: 380px) {
			.bar:has(> .beside) .swatch {
				display: none;
			}
		}

		@media (max-width: 340px) {
			.bar:has(> .beside) .here {
				display: none;
			}
		}

		/* The bubble says what it is: the room's name has the width. */
		.talk-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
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
