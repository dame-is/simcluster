<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { select, zoom as zoomBehavior, zoomIdentity, type ZoomBehavior } from 'd3';
	import { access, locked } from '#lib/atproto/access.svelte.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { CELL, FLOOR, ROOMS, type Room, type RoomId } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { panels } from '#lib/ui/panel.svelte.ts';
	import { arrangementFor, boxOf, focus, frame, hallSpots, type Transform } from './geometry.ts';
	import Inspector from './Inspector.svelte';
	import RoomTile from './RoomTile.svelte';

	/**
	 * The floor: every room a rectangle on one grid, and everyone who is
	 * around a disc, in the room they are in or in the halls between. It pans
	 * by dragging and zooms by wheel, pinch or the buttons (d3-zoom, as the Map
	 * room does), and whatever is picked is described in the panel beside it.
	 * In a wide window the panel can be put away, and the floor takes its room.
	 */

	/** How far out and in the floor goes: out as a multiple of the zoom that fits it, in as a plain scale. */
	const MIN_ZOOM = 0.6;
	const MAX_ZOOM = 3;
	/** The strip the zoom buttons take along the bottom: the floor is fitted above it, so they never cover a room. */
	const CONTROLS = 44;

	let size = $state({ w: 0, h: 0 });
	let t = $state<Transform>({ k: 1, x: 0, y: 0 });
	// One thing is picked at a time: a room, or a person.
	let roomId = $state<RoomId | null>(null);
	let personKey = $state<string | null>(null);
	let entering = $state<RoomId | null>(null);

	const uid = $props.id();
	const sideId = `${uid}-side`;
	const panel = panels.floor;

	let box: HTMLDivElement | undefined;
	let zoom: ZoomBehavior<HTMLDivElement, unknown> | undefined;
	// Whether the window is still where Fit put it: then a resize fits again.
	let fitted = true;

	const ready = $derived(size.w > 0 && size.h > 0);
	const arrangement = $derived(arrangementFor(size.w, size.h));
	const floor = $derived(FLOOR[arrangement]);
	const whole = $derived({ x: 0, y: 0, w: floor.cols * CELL, h: floor.rows * CELL });
	const fit = $derived(frame(whole, Math.max(size.w, 1), Math.max(size.h - CONTROLS, 1)));
	const minK = $derived(Math.min(fit.k * MIN_ZOOM, MAX_ZOOM));

	const people = $derived(presence.people);
	const hall = $derived(people.filter((p) => p.place === 'floor'));
	const spots = $derived(hallSpots(floor.halls, hall.length));

	const pickedRoom = $derived(ROOMS.find((r) => r.id === roomId) ?? null);
	const pickedPerson = $derived(people.find((p) => p.key === personKey) ?? null);
	const picked = $derived(pickedRoom !== null || pickedPerson !== null);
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
		if (fitted) moveTo(fit);
	});

	function zoomBy(factor: number) {
		if (!box || !zoom) return;
		fitted = false;
		if (still()) select(box).call(zoom.scaleBy, factor);
		else select(box).transition().duration(160).call(zoom.scaleBy, factor);
	}

	function fitAll() {
		fitted = true;
		moveTo(fit, 380);
	}

	function pickRoom(room: Room) {
		if (roomId === room.id) return enter(room);
		roomId = room.id;
		personKey = null;
		fitted = false;
		moveTo(focus(boxOf(room[arrangement]), size.w, size.h, t, 0.56, MAX_ZOOM), 420);
	}

	function pickPerson(person: Person) {
		personKey = person.key;
		roomId = null;
	}

	function clear() {
		roomId = personKey = null;
	}

	/** Go in: the room grows to fill the window, then its page takes over. */
	function enter(room: Room) {
		if (entering) return;
		entering = room.id;
		roomId = room.id;
		personKey = null;
		moveTo(frame(boxOf(room[arrangement]), size.w, size.h), 340, () => goto(resolve(room.path)));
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
			moveTo(fit);
		}
	}

	// The finer lines thin out as the cells get small, so a zoomed-out floor is not a grey mat.
	const fine = $derived(Math.max(0, Math.min(1, (CELL * t.k - 9) / 9)));
</script>

<div
	class="page"
	data-picked={picked ? '' : undefined}
	data-outside={outside || undefined}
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
					<span class="walker-name mono">{nameOf(person)}</span>
				</button>
			{/each}
		</div>

		<div class="controls" role="group" aria-label="Zoom">
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-label="Zoom out"
				disabled={t.k <= minK * 1.001}
				onclick={() => zoomBy(0.8)}
			>
				−
			</button>
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-label="Zoom in"
				disabled={t.k >= MAX_ZOOM * 0.999}
				onclick={() => zoomBy(1.25)}
			>
				+
			</button>
			<button class="btn" data-size="small" type="button" onclick={fitAll}>Fit</button>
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
	</div>

	<aside id={sideId} class="side" aria-label="Details">
		<Inspector
			room={pickedRoom}
			person={pickedPerson}
			onroom={pickRoom}
			onperson={pickPerson}
			onenter={enter}
			onclose={clear}
		/>
	</aside>
</div>

<style>
	.page {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		height: calc(100dvh - var(--header-h));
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

	.walker {
		position: absolute;
		display: grid;
		justify-items: center;
		gap: 3px;
		width: 60px;
		margin: -15px 0 0 -30px;
		padding: 0;
		background: none;
		border: 0;
		cursor: pointer;
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	.walker-name {
		max-width: 100%;
		padding: 0 4px;
		font-size: calc(13px * var(--mono-scale));
		font-weight: 500;
		line-height: 1.3;
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		background: var(--bg-primary);
	}

	.walker[data-picked] .walker-name {
		color: var(--bg-primary);
		background: var(--text-primary);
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

	.side-toggle {
		position: absolute;
		top: 12px;
		right: 12px;
		width: 34px;
		padding: 0;
	}

	/* The panel put away: the floor has the whole window. */
	@media (min-width: 761px) {
		.page[data-side='closed'] {
			grid-template-columns: minmax(0, 1fr);
		}

		.page[data-side='closed'] .side {
			display: none;
		}
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-height: 0;
		padding: 18px 16px 24px;
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--bg-secondary);
		border-left: var(--edge) solid var(--border-medium);
	}

	@media (max-width: 760px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr) auto;
		}

		.side {
			max-height: 46dvh;
			border-top: var(--edge) solid var(--border-medium);
			border-left: 0;
		}

		/* On a phone the floor has the screen until something is picked, unless there is signing in to do. */
		.page:not([data-picked]):not([data-outside]) .side {
			display: none;
		}

		.page[data-outside]:not([data-picked]) {
			grid-template-rows: minmax(160px, 1fr) auto;
		}

		.page[data-outside]:not([data-picked]) .side {
			max-height: 64dvh;
		}

		/* So the panel comes and goes by itself there, and needs no button. */
		.side-toggle {
			display: none;
		}
	}
</style>
