<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Person } from '#lib/data/presence.svelte.ts';
	import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
	import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { EASE, still } from '#lib/ui/motion.ts';
	import {
		enter,
		fill,
		nearestOf,
		newCrowd,
		remove,
		seeOff,
		step as letPass,
		type Walker
	} from './crowd.ts';
	import { cellNear, lanesOf, middleOf, onEdge, openCells, pick, type Point } from './roam.ts';
	import { roaming } from './roaming.svelte.ts';

	/**
	 * The cluster out on the network, on Home: a small plain circle for each
	 * of its accounts that made a record on Bluesky in the last half hour (the
	 * pulse, src/lib/simcluster/pulse.svelte.ts), about in the gaps between the
	 * rooms and the strip round the floor's edge. They stroll, hurry, stop by a
	 * wall, gather and walk off together (./crowd.ts). All of that is made up:
	 * nothing ties a circle to anyone, or a gathering to anything that was said.
	 * There are at most as many as there are open cells, past which the gaps
	 * would be full. They are drawn under the rooms and the people, and take no
	 * presses.
	 *
	 * When someone comes to the site, the circle nearest where their disc goes
	 * flies there and turns into them: a picture of their coming in, not a
	 * claim that they were that circle. Their disc is kept out of sight while
	 * it flies (`arriving`). When someone goes, their disc shrinks back into a
	 * circle that walks to the floor's edge and fades there, rather than joining
	 * the rest, so the circles stay as many as the count. A crowd coming or
	 * going at once (more than four) just appears or goes.
	 *
	 * Someone who has asked for less motion sees the circles standing still,
	 * some of them gathered, and the newcomer's disc simply there, or gone.
	 */
	let {
		people,
		known,
		quiet = false,
		arriving = $bindable(new Set())
	}: {
		/** Everyone around, you first. */
		people: Person[];
		/** Whether it is known yet who is around: until it is, nobody is new. */
		known: boolean;
		/** While a room is being gone into: nobody is flown in. */
		quiet?: boolean;
		/** The keys of those flying in now, whose own discs wait out of sight. */
		arriving?: ReadonlySet<string>;
	} = $props();

	const lanes = lanesOf(FLOOR.cols, FLOOR.rows, [
		...ROOMS.map((room) => room.cells),
		FLOOR.centre,
		...FLOOR.halls
	]);
	const cells = openCells(lanes);
	const edges = cells.filter((cell) => onEdge(lanes, cell));
	/** Kept out of the way of the page's reactivity, as `live` is: it changes every frame. */
	const crowd = newCrowd(lanes);
	const WIDE = FLOOR.cols * CELL;
	const TALL = FLOOR.rows * CELL;
	/** How big a circle is, in the floor's units. */
	const R = 3.5;
	/** How long one takes to fade in or out, and how long between one coming or going and the next. */
	const FADE = 900;
	const EVERY = 400;
	/** How often they are moved: about thirty times a second is smooth at this pace. */
	const FRAME = 32;
	/** One circle, as a piece of a path that starts R to the left of its middle. */
	const ring = `a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`;

	const want = $derived(Math.min(cells.length, clusterPulse.value?.active ?? 0));

	/**
	 * One of them. Those walking are drawn together as one path, rewritten each
	 * frame, so the browser has one thing to redraw and not a couple of hundred.
	 * Only the few fading in or out at a time are circles of their own.
	 */
	type Dot = {
		walker: Walker;
		fading: 'in' | 'out' | null;
		node?: SVGCircleElement;
		/** Someone who has left the site, walking off: not one of the count. */
		going?: boolean;
	};
	const counted = (dot: Dot) => dot.fading !== 'out' && !dot.going;
	/** Every one there is, by a number of its own. */
	const live = new Map<number, Dot>();
	let fades = $state<{ id: number; out: boolean }[]>([]);
	/** Whether the first of them have come: the path fades in with them. */
	let come = $state(false);
	let path = $state<SVGPathElement>();
	let made = 0;
	let changeAt = 0;

	/**
	 * Bring how many there are towards how many there should be: at once the
	 * first time, or for `all` (when nothing moves), and after that one at a time.
	 */
	function balance(now: number, all: boolean) {
		let count = 0;
		for (const dot of live.values()) if (counted(dot)) count++;
		if (count === want) return;
		const first = !come;
		if (!all && !first && now < changeAt) return;
		const staying = [...live.entries()].filter(([, dot]) => counted(dot));
		changeAt = now + EVERY;
		const many = all || first ? Math.abs(want - staying.length) : 1;
		if (first) {
			for (const walker of fill(crowd, many, Math.random)) {
				live.set(++made, { walker, fading: null });
			}
			come = true;
		} else if (staying.length < want) {
			for (let n = 0; n < many; n++) {
				const id = ++made;
				// Later ones come in from the edge; with nothing moving, they are simply somewhere.
				const walker = enter(crowd, pick(all ? cells : edges, Math.random), Math.random);
				live.set(id, { walker, fading: all ? null : 'in' });
				if (!all) {
					fades = [...fades, { id, out: false }];
					setTimeout(() => settle(id), FADE);
				}
			}
		} else {
			for (let n = 0; n < many; n++) {
				const [id, dot] = staying.splice(Math.floor(Math.random() * staying.length), 1)[0];
				if (all) {
					drop(id);
					continue;
				}
				fadeOut(id, dot);
			}
		}
	}

	function fadeOut(id: number, dot: Dot) {
		dot.fading = 'out';
		fades = [...fades.filter((fade) => fade.id !== id), { id, out: true }];
		setTimeout(() => drop(id), FADE);
	}

	/** One that has faded in walks on with the rest. */
	function settle(id: number) {
		const dot = live.get(id);
		if (dot?.fading !== 'in') return;
		dot.fading = null;
		dot.node = undefined;
		fades = fades.filter((fade) => fade.id !== id);
	}

	function drop(id: number) {
		const dot = live.get(id);
		if (dot) remove(crowd, dot.walker);
		live.delete(id);
		fades = fades.filter((fade) => fade.id !== id);
	}

	const placed = ({ x, y }: Point) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;

	function draw() {
		let d = '';
		for (const { walker, fading, node } of live.values()) {
			if (fading) node?.setAttribute('transform', placed(walker));
			else d += `M${(walker.x - R).toFixed(1)} ${walker.y.toFixed(1)}${ring}`;
		}
		path?.setAttribute('d', d);
	}

	/** A fading circle's element, once drawn: put where it is at once, so it does not show at the corner first. */
	const seat = (id: number) => (node: SVGCircleElement) => {
		const dot = live.get(id);
		if (dot) {
			dot.node = node;
			node.setAttribute('transform', placed(dot.walker));
		}
		return () => {
			const gone = live.get(id);
			if (gone?.node === node) gone.node = undefined;
		};
	};

	// Home watches the count for as long as it is open; the day it has no use for.
	$effect(() => clusterPulse.watch({ day: false }));

	// Nothing moving: as many as there should be, at once, where they stand.
	$effect(() => {
		if (!still()) return;
		// Again once the path is there to draw on: it comes with the first of them.
		void want;
		void path;
		untrack(() => {
			// Anyone who was on their way off when the moving stopped has gone.
			for (const [id, dot] of [...live]) if (dot.going) drop(id);
			balance(performance.now(), true);
			draw();
		});
	});

	$effect(() => {
		if (still()) return;
		let frame = 0;
		let last = -Infinity;
		const step = (now: number) => {
			frame = requestAnimationFrame(step);
			if (now - last < FRAME) return;
			balance(now, false);
			letPass(crowd, now - last, Math.random);
			last = now;
			// Whoever was walking off and has got to the edge fades there.
			for (const [id, dot] of live) if (dot.walker.gone && !dot.fading) fadeOut(id, dot);
			draw();
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	});

	/* ── Coming and going ── */

	type Spot = { x: number; y: number; size: number };
	type Ghost = {
		key: string;
		person: Person;
		/** Where their disc is, or was, and how big, in the floor's units. */
		disc: Spot;
		/** Where the circle is, or is to be. */
		lane: Point;
		way: 'in' | 'out';
	};
	let ghosts = $state<Ghost[]>([]);
	let svg = $state<SVGSVGElement>();
	/** Who was around last time, once it is known: anyone not among them is new, and anyone among them missing now has gone. */
	let seen: Map<string, Person> | null = null;
	/** Where each disc was drawn just before the last change in who is around. */
	let seats = new Map<string, Spot>();
	/** At most this many are flown in, or seen off, at once. */
	const AT_ONCE = 4;

	/** Where something on the floor is drawn, in the floor's own units. */
	function spotOf(el: Element): Spot | null {
		const box = svg?.getBoundingClientRect();
		const k = box ? box.width / WIDE : 0;
		const r = el.getBoundingClientRect();
		if (!box || !k || !r.width) return null;
		return {
			x: (r.left + r.width / 2 - box.left) / k,
			y: (r.top + r.height / 2 - box.top) / k,
			size: r.width / k
		};
	}

	function measure(): Map<string, Spot> {
		const out = new Map<string, Spot>();
		for (const seat of svg?.parentElement?.querySelectorAll<HTMLElement>('[data-seat]') ?? []) {
			const spot = spotOf(seat.querySelector('.disc') ?? seat);
			if (spot && seat.dataset.seat) out.set(seat.dataset.seat, spot);
		}
		return out;
	}

	// Just before the rooms redraw for a change in who is around: where everyone is, while they are all still drawn.
	$effect.pre(() => {
		void people;
		untrack(() => {
			if (!quiet && !still()) seats = measure();
		});
	});

	$effect(() => {
		const here = new Map(people.map((person) => [person.key, person]));
		const ready = known;
		untrack(() => {
			if (!ready) {
				seen = null;
				return;
			}
			const before = seen;
			seen = here;
			if (!before || quiet || still()) return;
			const come = people.filter((person) => !person.you && !before.has(person.key));
			const gone = [...before.values()].filter((person) => !person.you && !here.has(person.key));
			if (come.length) void welcome(come.slice(0, AT_ONCE));
			for (const person of gone.slice(0, AT_ONCE)) farewell(person);
		});
	});

	/** The circle of the count nearest a point, taken off the floor to fly: where it was, or null if there is none. */
	function take(point: Point): Point | null {
		const staying = [...live.entries()].filter(([, dot]) => counted(dot));
		const i = nearestOf(
			staying.map(([, dot]) => dot.walker),
			point
		);
		if (i < 0) return null;
		const [id, { walker }] = staying[i];
		drop(id);
		return { x: walker.x, y: walker.y };
	}

	/**
	 * Fly a circle in for each newcomer, once the rooms have drawn their discs
	 * and each can be measured. Where a disc can't be found (a room too full to
	 * show it), the circle goes to the count of the rest.
	 */
	async function welcome(come: Person[]) {
		arriving = new Set([...arriving, ...come.map((person) => person.key)]);
		await tick();
		const floor = svg?.parentElement;
		const flying: Ghost[] = [];
		for (const person of come) {
			const seat = floor?.querySelector(`[data-seat="${CSS.escape(person.key)}"]`);
			const more = floor?.querySelector(`.tile[data-room="${CSS.escape(person.place)}"] .more`);
			const found = seat ? spotOf(seat.querySelector('.disc') ?? seat) : more ? spotOf(more) : null;
			const disc = found && (seat ? found : { ...found, size: 26 });
			const lane = disc && take(disc);
			if (!disc || !lane) {
				land(person.key);
				continue;
			}
			flying.push({ key: person.key, person, disc, lane, way: 'in' });
		}
		ghosts = [...ghosts, ...flying];
	}

	function land(key: string) {
		arriving = new Set([...arriving].filter((k) => k !== key));
		ghosts = ghosts.filter((ghost) => ghost.key !== key);
	}

	/** See someone off: from where their disc was, into a circle in the nearest gap, which then walks off. */
	function farewell(person: Person) {
		const disc = seats.get(person.key);
		const cell = disc ? cellNear(lanes, disc) : -1;
		if (!disc || cell < 0) return;
		const lane = middleOf(lanes, cell);
		ghosts = [...ghosts, { key: `${person.key} going`, person, disc, lane, way: 'out' }];
	}

	/** The disc has shrunk into its circle: it walks to the floor's edge, and fades there. */
	function walkAway(ghost: Ghost) {
		ghosts = ghosts.filter((g) => g.key !== ghost.key);
		if (still()) return;
		live.set(++made, { walker: seeOff(crowd, ghost.lane, Math.random), fading: null, going: true });
	}

	/**
	 * The flight between a circle's place and size and a disc's, a little longer
	 * the further it goes. Going is coming in played backwards, gathering speed.
	 */
	const fly = (ghost: Ghost) => (node: HTMLElement) => {
		const dx = ghost.lane.x - ghost.disc.x;
		const dy = ghost.lane.y - ghost.disc.y;
		const duration = Math.min(1400, 750 + Math.hypot(dx, dy) * 0.6);
		const small = (2 * R) / ghost.disc.size;
		const timing: KeyframeAnimationOptions = {
			duration,
			fill: 'both',
			direction: ghost.way === 'in' ? 'normal' : 'reverse'
		};
		const flight = node.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(${small})` },
				{ transform: 'translate(0, 0) scale(1)' }
			],
			{ ...timing, easing: EASE.move }
		);
		const dot = node
			.querySelector('.ghost-dot')
			?.animate([{ opacity: 0.45 }, { opacity: 0.8, offset: 0.5 }, { opacity: 0 }], timing);
		const face = node
			.querySelector('.ghost-face')
			?.animate(
				[{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1, offset: 0.85 }],
				timing
			);
		flight.onfinish = () => (ghost.way === 'in' ? land(ghost.key) : walkAway(ghost));
		return () => [flight, dot, face].forEach((a) => a?.cancel());
	};
</script>

<svg
	class="roam"
	width={WIDE}
	height={TALL}
	viewBox="0 0 {WIDE} {TALL}"
	aria-hidden="true"
	data-lit={roaming.lit || undefined}
	data-stale={(clusterPulse.value && !clusterPulse.value.fresh) || undefined}
	bind:this={svg}
>
	{#if come}
		<path class="walking" bind:this={path} />
	{/if}
	{#each fades as fade (fade.id)}
		<circle r={R} data-out={fade.out || undefined} {@attach seat(fade.id)} />
	{/each}
</svg>

{#each ghosts as ghost (ghost.key)}
	<div
		class="ghost"
		aria-hidden="true"
		style:left="{ghost.disc.x}px"
		style:top="{ghost.disc.y}px"
		style:--s="{ghost.disc.size}px"
		{@attach fly(ghost)}
	>
		<i class="ghost-dot"></i>
		<span class="ghost-face"><Disc person={ghost.person} size={ghost.disc.size} /></span>
	</div>
{/each}

<style>
	.roam {
		position: absolute;
		top: 0;
		left: 0;
		overflow: visible;
		pointer-events: none;
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	/* Quiet: the floor's own faint ink, so they are there to be seen and nothing to read. */
	.walking,
	circle {
		fill: var(--text-tertiary);
		fill-opacity: 0.45;
		animation: appear 1.2s var(--ease-soft) both;
		transition:
			fill var(--motion-panel) var(--ease-soft),
			fill-opacity var(--motion-panel) var(--ease-soft);
	}

	/* Pointed out from the count in a menu: in the colour of its dot, which is grey when the count is stale. */
	.roam[data-lit] :is(.walking, circle) {
		fill: var(--status-live);
		fill-opacity: 0.85;
	}

	.roam[data-lit][data-stale] :is(.walking, circle) {
		fill: var(--text-secondary);
	}

	circle {
		animation-duration: 0.9s;
	}

	circle[data-out] {
		animation: vanish 0.9s var(--ease-soft) both;
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	@keyframes vanish {
		to {
			opacity: 0;
		}
	}

	/* One coming in: a circle that grows into their disc, over the rooms. */
	.ghost {
		position: absolute;
		z-index: 2;
		width: var(--s);
		height: var(--s);
		margin: calc(var(--s) / -2) 0 0 calc(var(--s) / -2);
		pointer-events: none;
	}

	.ghost-dot {
		position: absolute;
		inset: 0;
		background: var(--text-tertiary);
		border-radius: 50%;
		opacity: 0.45;
	}

	.ghost-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
	}
</style>
