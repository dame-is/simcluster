<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { select, zoom as zoomBehavior, zoomIdentity, type ZoomBehavior } from 'd3';
	import { access, locked } from '#lib/atproto/access.svelte.ts';
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { CELL, FLOOR, ROOMS, subroomsOf, type Room, type RoomId } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { swap } from '#lib/ui/motion.ts';
	import { panels } from '#lib/ui/panel.svelte.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { travels } from '#lib/ui/travel.ts';
	import {
		arrangementFor,
		boxOf,
		focus,
		frame,
		hallSpots,
		inset,
		type Insets,
		type Transform
	} from './geometry.ts';
	import Inspector from './Inspector.svelte';
	import RoomTile from './RoomTile.svelte';

	/**
	 * The floor: every room a rectangle on one grid, and everyone who is
	 * around a disc, in the room they are in or in the halls between. It pans
	 * by dragging and zooms by wheel, pinch or the buttons (d3-zoom, as the Map
	 * room does), and whatever is picked is described in the panel beside it.
	 * In a wide window the panel can be put away: it slides off the side, and
	 * the floor takes its room, fitting itself again as the room opens. What
	 * the panel says changes with a short fade when the pick does.
	 *
	 * On a phone the floor has the whole screen, under the site's dock, and
	 * the panel is a sheet that comes up over its foot when there is something
	 * to say: a room or a person was picked, or the visitor is not in the
	 * group yet. The floor is fitted, and a picked room centred, in what the
	 * sheet and the dock leave clear.
	 */

	/** How far out and in the floor goes: out as a multiple of the zoom that fits it, in as a plain scale. */
	const MIN_ZOOM = 0.6;
	const MAX_ZOOM = 3;
	/** The strip the zoom buttons take along the bottom: the floor is fitted above it, so they never cover a room. */
	const CONTROLS = 44;

	let size = $state({ w: 0, h: 0 });
	/** On a phone, how much of the floor's foot the sheet and the dock cover, and how much of its head the status bar does. */
	let covered = $state<Insets>({ top: 0, bottom: 0 });
	let t = $state<Transform>({ k: 1, x: 0, y: 0 });
	// One thing is picked at a time: a room, or a person.
	let roomId = $state<RoomId | null>(null);
	let personKey = $state<string | null>(null);
	let entering = $state<RoomId | null>(null);

	const uid = $props.id();
	const sideId = `${uid}-side`;
	const panel = panels.floor;

	let box: HTMLDivElement | undefined;
	let lower: HTMLDivElement | undefined;
	let zoom: ZoomBehavior<HTMLDivElement, unknown> | undefined;
	// Whether the window is still where Fit put it: then a resize fits again.
	let fitted = $state(true);
	// Whether it was, before a room was picked: then putting the room down fits it again.
	let wasFitted = false;
	// Where Fit last put the window, so a fit that is already under way is not started again.
	let fitAt: Transform | null = null;

	const ready = $derived(size.w > 0 && size.h > 0);
	const arrangement = $derived(arrangementFor(size.w, size.h));
	const floor = $derived(FLOOR[arrangement]);
	const whole = $derived({ x: 0, y: 0, w: floor.cols * CELL, h: floor.rows * CELL });
	/** What stands over the floor's edges: the zoom buttons in a wide window, the sheet and the dock on a phone. */
	const insets = $derived<Insets>(display.phone ? covered : { top: 0, bottom: CONTROLS });
	// A phone has no width to spare, so the floor is fitted without half of the clear cell round it.
	const fit = $derived(
		frame(display.phone ? inset(whole, CELL / 2) : whole, Math.max(size.w, 1), size.h, 0, insets)
	);
	const minK = $derived(Math.min(fit.k * MIN_ZOOM, MAX_ZOOM));

	const people = $derived(presence.people);
	const hall = $derived(people.filter((p) => p.place === 'floor'));
	const spots = $derived(hallSpots(floor.halls, hall.length));

	const pickedRoom = $derived(ROOMS.find((r) => r.id === roomId) ?? null);
	const pickedPerson = $derived(people.find((p) => p.key === personKey) ?? null);
	const picked = $derived(pickedRoom !== null || pickedPerson !== null);
	/** Whether it is still being found out who this is, and what they are to the group. */
	const checking = $derived(access().kind === 'checking');
	/** Whether this person is outside the group, so the panel has something to say to them. */
	const outside = $derived(access().kind !== 'member');

	const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	function moveTo(to: Transform, ms = 0, then?: () => void) {
		if (!box || !zoom) return then?.();
		const target = zoomIdentity.translate(to.x, to.y).scale(to.k);
		if (ms && !still()) {
			const move = select(box).transition().duration(ms).call(zoom.transform, target);
			if (then) move.on('end', then);
		} else {
			select(box).call(zoom.transform, target);
			then?.();
		}
	}

	/**
	 * How much of the floor is covered, read from the page as it is laid out
	 * now. The top is the lower part's scroll margin, which the stylesheet
	 * sets to the status bar's height: a length the browser has worked out.
	 */
	function coveredNow(): Insets {
		if (!lower) return { top: 0, bottom: 0 };
		return {
			top: parseFloat(getComputedStyle(lower).scrollMarginTop) || 0,
			bottom: lower.offsetHeight
		};
	}

	function lowerPart(node: HTMLDivElement) {
		lower = node;
		const measure = () => {
			const now = coveredNow();
			if (now.top !== covered.top || now.bottom !== covered.bottom) covered = now;
		};
		const watcher = new ResizeObserver(measure);
		watcher.observe(node);
		measure();
		return () => {
			watcher.disconnect();
			lower = undefined;
		};
	}

	function viewport(node: HTMLDivElement) {
		box = node;
		const measure = () => (size = { w: node.clientWidth, h: node.clientHeight });
		const watcher = new ResizeObserver(measure);
		watcher.observe(node);
		measure();
		zoom = zoomBehavior<HTMLDivElement, unknown>()
			.filter((event: Event) => !(event as MouseEvent).button)
			.on('zoom', (event) => {
				const { k, x, y } = event.transform;
				if (event.sourceEvent) fitted = false;
				t = { k, x, y };
			});
		// A double click is two picks, not a zoom.
		select(node).call(zoom).on('dblclick.zoom', null);
		return () => {
			watcher.disconnect();
			select(node).on('.zoom', null);
			box = zoom = undefined;
		};
	}

	// The window or the arrangement changed: the limits follow, and a floor still fitted is fitted again.
	$effect(() => {
		if (!zoom || !ready) return;
		zoom
			.extent([
				[0, 0],
				[size.w, size.h]
			])
			.scaleExtent([minK, MAX_ZOOM])
			.translateExtent([
				[-whole.w * 0.5, -whole.h * 0.5],
				[whole.w * 1.5, whole.h * 1.5]
			]);
		const to = fit;
		untrack(() => {
			if (!fitted || (fitAt && fitAt.k === to.k && fitAt.x === to.x && fitAt.y === to.y)) return;
			fitAt = to;
			moveTo(to);
		});
	});

	function zoomBy(factor: number) {
		if (!box || !zoom) return;
		fitted = false;
		if (still()) select(box).call(zoom.scaleBy, factor);
		else select(box).transition().duration(160).call(zoom.scaleBy, factor);
	}

	function fitAll() {
		fitted = true;
		fitAt = fit;
		moveTo(fit, 380);
	}

	async function pickRoom(room: Room) {
		if (roomId === room.id) return enter(room);
		if (!picked) wasFitted = fitted;
		roomId = room.id;
		personKey = null;
		fitted = false;
		// On a phone the sheet is over the floor by now: the room goes to the middle of what it leaves.
		await tick();
		const over = display.phone ? coveredNow() : insets;
		moveTo(focus(boxOf(room[arrangement]), size.w, size.h, t, 0.56, MAX_ZOOM, over), 420);
	}

	function pickPerson(person: Person) {
		if (!picked) wasFitted = fitted;
		personKey = person.key;
		roomId = null;
	}

	/** Put down what was picked, and go back to the whole floor if that is where the pick started. */
	function clear() {
		if (!picked) return;
		roomId = personKey = null;
		if (wasFitted && !fitted) {
			// Once the sheet has gone, so the floor is fitted to the screen it leaves.
			void tick().then(() => {
				if (display.phone) covered = coveredNow();
				fitAll();
			});
		}
		wasFitted = false;
	}

	/**
	 * Go in. Where the browser can show the room's page opening out of its
	 * tile (src/lib/ui/travel.ts), it goes at once and that is the move.
	 * Otherwise the room grows to fill the window, and then its page takes over.
	 */
	function enter(room: Room) {
		if (entering) return;
		if (travels()) return void goto(resolve(room.path));
		entering = room.id;
		roomId = room.id;
		personKey = null;
		moveTo(frame(boxOf(room[arrangement]), size.w, size.h), 340, () => goto(resolve(room.path)));
	}

	/** The floor's own keys work from the sheet too, so Escape closes it wherever the focus is. */
	function onescape(event: KeyboardEvent) {
		if (event.key === 'Escape' && picked && !event.defaultPrevented) clear();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && picked) return clear();
		if (!box || !zoom || event.target !== event.currentTarget) return;
		const step = 80 / t.k;
		const pan: Record<string, [number, number]> = {
			ArrowLeft: [step, 0],
			ArrowRight: [-step, 0],
			ArrowUp: [0, step],
			ArrowDown: [0, -step]
		};
		if (pan[event.key]) {
			event.preventDefault();
			fitted = false;
			select(box).call(zoom.translateBy, ...pan[event.key]);
		} else if (event.key === '+' || event.key === '=') zoomBy(1.25);
		else if (event.key === '-') zoomBy(0.8);
		else if (event.key === '0') {
			fitted = true;
			fitAt = fit;
			moveTo(fit);
		}
	}

	// The finer lines thin out as the cells get small, so a zoomed-out floor is not a grey mat.
	const fine = $derived(Math.max(0, Math.min(1, (CELL * t.k - 9) / 9)));
</script>

<div
	class="page"
	data-picked={picked ? '' : undefined}
	data-outside={(outside && !checking) || undefined}
	data-side={panel.open ? undefined : 'closed'}
>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="floor"
		data-entering={entering ? '' : undefined}
		role="group"
		aria-label="The floor: every room, and who is where. Arrow keys move it, plus and minus zoom, zero fits it."
		tabindex="0"
		style:--gs="{CELL * t.k}px"
		style:--k={t.k}
		style:--gx="{t.x}px"
		style:--gy="{t.y}px"
		style:--fine={fine}
		{onkeydown}
		{@attach viewport}
	>
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="world"
			style:width="{whole.w}px"
			style:height="{whole.h}px"
			style:transform="translate({t.x}px, {t.y}px) scale({t.k})"
			style:visibility={ready ? 'visible' : 'hidden'}
			onclick={(event) => {
				if (event.target === event.currentTarget) clear();
			}}
		>
			{#each ROOMS as room (room.id)}
				<div class="slot" data-entering={entering === room.id ? '' : undefined}>
					<RoomTile
						{room}
						cells={room[arrangement]}
						people={people.filter((p) => p.place === room.id)}
						picked={pickedRoom?.id === room.id}
						locked={locked(room)}
						unseen={outside}
						pending={checking}
						inner={subroomsOf(room.id)}
						onpick={() => pickRoom(room)}
						onenter={() => enter(room)}
					/>
				</div>
			{/each}

			{#each hall as person, i (person.key)}
				<button
					class="walker"
					type="button"
					data-picked={pickedPerson?.key === person.key || undefined}
					style:left="{spots[i]?.x ?? 0}px"
					style:top="{spots[i]?.y ?? 0}px"
					aria-pressed={pickedPerson?.key === person.key}
					onclick={() => pickPerson(person)}
				>
					<Disc {person} size={30} />
				</button>
			{/each}
		</div>
	</div>

	<button
		class="btn side-toggle"
		data-size="small"
		type="button"
		aria-expanded={panel.open}
		aria-controls={sideId}
		aria-label={panel.open ? 'Hide the panel' : 'Show the panel'}
		title={panel.open ? 'Hide the panel' : 'Show the panel'}
		onclick={() => panel.toggle()}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<rect
				x="1.75"
				y="2.75"
				width="12.5"
				height="10.5"
				rx="1.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
			/>
			{#if panel.open}
				<path
					d="M10 3v10h3.5a.75.75 0 0 0 .75-.75v-8.5a.75.75 0 0 0-.75-.75z"
					fill="currentColor"
				/>
			{:else}
				<path d="M10 3v10" fill="none" stroke="currentColor" stroke-width="1.5" />
			{/if}
		</svg>
	</button>

	<!-- In a wide window these two stand apart: the buttons in the floor's corner, the panel beside it. On a phone they are one stack over its foot. -->
	<div class="lower" {@attach lowerPart}>
		<div class="controls" role="group" aria-label="Zoom" data-fitted={fitted || undefined}>
			<button
				class="btn step"
				data-size="small"
				type="button"
				aria-label="Zoom out"
				disabled={t.k <= minK * 1.001}
				onclick={() => zoomBy(0.8)}
			>
				−
			</button>
			<button
				class="btn step"
				data-size="small"
				type="button"
				aria-label="Zoom in"
				disabled={t.k >= MAX_ZOOM * 0.999}
				onclick={() => zoomBy(1.25)}
			>
				+
			</button>
			<button class="btn" data-size="small" type="button" onclick={fitAll}>
				<span class="fit-long">Whole floor</span><span class="fit-short">Fit</span>
			</button>
		</div>

		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<aside id={sideId} class="side" aria-label="Details" onkeydown={onescape}>
			{#key pickedRoom?.id ?? pickedPerson?.key ?? ''}
				<div class="says" in:swap out:swap>
					<Inspector
						room={pickedRoom}
						person={pickedPerson}
						onroom={pickRoom}
						onperson={pickPerson}
						onenter={enter}
						onclose={clear}
					/>
				</div>
			{/key}
		</aside>
	</div>
</div>

<style>
	.page {
		--side: 320px;
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--side);
		height: calc(100dvh - var(--bar-h));
		/* The panel goes off this edge when it is put away. */
		overflow: hidden;
		transition: grid-template-columns var(--motion-panel) var(--ease-soft);
	}

	.floor {
		position: relative;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		cursor: grab;
		touch-action: none;
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line-strong) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line-strong) 1px, transparent 1px),
			linear-gradient(
				rgba(var(--grid-rgb), calc(var(--grid-alpha) * var(--fine))) 1px,
				transparent 1px
			),
			linear-gradient(
				90deg,
				rgba(var(--grid-rgb), calc(var(--grid-alpha) * var(--fine))) 1px,
				transparent 1px
			);
		background-size:
			calc(var(--gs) * 5) calc(var(--gs) * 5),
			calc(var(--gs) * 5) calc(var(--gs) * 5),
			var(--gs) var(--gs),
			var(--gs) var(--gs);
		background-position: var(--gx) var(--gy);
	}

	.floor:active {
		cursor: grabbing;
	}

	.floor:focus {
		outline: none;
	}

	.floor:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: -2px;
	}

	.world {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
	}

	.slot {
		display: contents;
	}

	/* Going in: the other rooms and the halls step back as the one room grows. */
	.floor[data-entering] .slot:not([data-entering]) :global(.tile),
	.floor[data-entering] .walker {
		opacity: 0;
	}

	/*
	 * Someone in the halls: only their disc, since a name seldom fits there.
	 * The button is larger than the disc, so a thumb finds it; pressed, their
	 * card comes up in the panel, and the disc stays ringed while it is up.
	 */
	.walker {
		position: absolute;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin: -22px 0 0 -22px;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 50%;
		cursor: pointer;
		transition:
			opacity var(--motion-panel) var(--ease-soft),
			transform var(--motion-quick) var(--ease-soft);
	}

	.walker:hover {
		transform: scale(1.08);
	}

	.walker[data-picked] {
		transform: scale(1.12);
	}

	.walker[data-picked] :global(.disc) {
		box-shadow:
			0 0 0 2px var(--bg-primary),
			0 0 0 4px var(--text-primary);
	}

	@media (prefers-reduced-motion: reduce) {
		.walker:hover,
		.walker[data-picked] {
			transform: none;
		}
	}

	/* In a wide window the lower part is not a box: its two parts are placed on the page themselves. */
	.lower {
		display: contents;
	}

	.controls {
		position: absolute;
		left: 12px;
		bottom: 12px;
		display: flex;
		gap: 4px;
	}

	.controls .btn {
		min-width: 34px;
	}

	.fit-long {
		display: none;
	}

	/* The button keeps to the panel's edge, and goes across with it. */
	.side-toggle {
		position: absolute;
		top: 12px;
		right: 12px;
		width: 34px;
		padding: 0;
		translate: calc(var(--side) * -1) 0;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft),
			transform var(--motion-press) var(--ease-soft),
			translate var(--motion-panel) var(--ease-soft);
	}

	/*
	 * The panel put away: its column closes, quicker than it opens, and the
	 * floor has the whole window. The panel keeps its width and goes off the
	 * page's edge, so nothing in it is squeezed on the way, and once it is
	 * off it is out of reach of the keyboard too.
	 */
	@media (min-width: 761px) {
		.side {
			width: var(--side);
			transition: visibility 0s;
		}

		.page[data-side='closed'] {
			grid-template-columns: minmax(0, 1fr) 0px;
			transition-duration: var(--motion-quick);
			transition-timing-function: var(--ease-exit);
		}

		.page[data-side='closed'] .side {
			visibility: hidden;
			transition: visibility 0s linear var(--motion-quick);
		}

		.page[data-side='closed'] .side-toggle {
			translate: 0 0;
			transition-duration:
				var(--motion-quick), var(--motion-quick), var(--motion-press), var(--motion-quick);
			transition-timing-function:
				var(--ease-soft), var(--ease-soft), var(--ease-soft), var(--ease-exit);
		}
	}

	/* What it says now, and for a moment what it said before, stand in the one place. */
	.side {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		min-height: 0;
		padding: 18px 16px 24px;
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--bg-secondary);
		border-left: var(--edge) solid var(--border-medium);
	}

	.says {
		grid-area: 1 / 1;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}

	/*
	 * A phone: the floor is the screen. Over its foot, from the bottom up:
	 * the room left for the dock, the sheet when there is one, and a way back
	 * to the whole floor once it has been moved.
	 */
	@media (max-width: 760px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
		}

		/* The whole floor on a phone is drawn under full size, so the tiles' small print starts larger. */
		.world {
			--status-size: 17px;
		}

		.lower {
			/* Read by the floor, so nothing is fitted under a status bar: it moves nothing here. */
			scroll-margin-top: var(--inset-top);
			position: absolute;
			inset: auto 0 0 0;
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: 8px;
			padding: 0 var(--dock-gap) calc(var(--dock-space) + 2px);
			pointer-events: none;
		}

		.lower > * {
			pointer-events: auto;
		}

		/* Two fingers zoom a phone's floor; the one button left brings the whole of it back. */
		.controls {
			position: static;
		}

		.controls .step,
		.controls[data-fitted] {
			display: none;
		}

		.controls .btn {
			box-shadow: var(--shadow-pop);
		}

		.fit-long {
			display: inline;
		}

		.fit-short {
			display: none;
		}

		.side {
			align-self: stretch;
			max-height: 52dvh;
			padding: 14px 16px 16px;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-strong);
			border-radius: var(--radius-dock);
			box-shadow: var(--shadow-pop);
			/* The sheet comes up a little way from the dock when there is something to say. */
			transition:
				opacity var(--motion-quick) var(--ease-soft),
				translate var(--motion-quick) var(--ease-soft);
		}

		@starting-style {
			.side {
				opacity: 0;
				translate: 0 12px;
			}
		}

		.says {
			gap: 12px;
		}

		/* A member has the floor to themselves until they pick something, and so does someone not known yet. */
		.page:not([data-picked]):not([data-outside]) .side {
			display: none;
		}

		/* The sheet comes and goes by itself there, and needs no button. */
		.side-toggle {
			display: none;
		}
	}
</style>
