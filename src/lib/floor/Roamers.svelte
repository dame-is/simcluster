<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Person } from '#lib/data/presence.svelte.ts';
	import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
	import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { EASE, still } from '#lib/ui/motion.ts';
	import {
		catchUp,
		cellNear,
		lanesOf,
		nearestOf,
		offAt,
		onEdge,
		openCells,
		PACE,
		setOff,
		walkOff,
		whereAt,
		type Roamer
	} from './roam.ts';
	import { roaming } from './roaming.svelte.ts';

	/**
	 * The cluster out on the network, on Home: a small plain circle for each
	 * of its accounts that made a record on Bluesky in the last half hour, as
	 * the consumer counts them (the pulse, src/lib/simcluster/pulse.svelte.ts),
	 * walking the gaps between the rooms and the strip round the floor's edge
	 * (./roam.ts). The number is the one the menus of who is around show;
	 * where the circles walk is made up, and nothing ties one to anyone. At
	 * most one to an open cell, past which the gaps would be full.
	 *
	 * When the count goes up, the new ones come in from the floor's edge, one
	 * at a time; when it goes down, as many fade where they are. The count is
	 * asked for while Home is open, in a tab that is being looked at.
	 *
	 * When someone comes to the site, the circle nearest where their disc goes
	 * flies there, grows, and turns into them. That is a picture of their
	 * coming in, not a claim that they were that circle. Their disc is kept out
	 * of sight while it flies (`arriving`, for the floor to pass to the rooms
	 * and the halls). Those who were around when the floor opened are not
	 * flown in, and nor is anyone while a room is being gone into (`quiet`).
	 *
	 * When someone goes, their disc shrinks back into a circle in the nearest
	 * gap, which walks the shortest way to the floor's edge and fades there.
	 * It walks off rather than joining the rest, so the circles stay as many
	 * as the count. Where each disc is drawn is noted just before the rooms
	 * redraw for a change in who is around, since by the time someone is
	 * missing their disc is gone. A crowd coming or going at once (more than
	 * four) just appears or goes.
	 *
	 * Pointing at the count in a menu of who is around, or on the button the
	 * menu opens from, lights the circles up in the colour of its dot
	 * (./roaming.svelte.ts).
	 *
	 * Someone who has asked for less motion sees the circles standing still,
	 * here and there, and the newcomer's disc simply there, or gone.
	 *
	 * They are drawn under the rooms and the people and take no presses: they
	 * are the floor's weather, not something to pick.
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
	 * One of them: where it is going, and whether it is fading in or out.
	 * Those walking are drawn together as one path, rewritten each frame, so
	 * the browser has one thing to redraw and not a couple of hundred; only
	 * the few fading in or out at a time are circles of their own.
	 */
	type Dot = {
		roamer: Roamer;
		fading: 'in' | 'out' | null;
		node?: SVGCircleElement;
		/** Someone who has left the site, walking off: not one of the count. */
		going?: boolean;
	};
	/** One of the count: not fading out, and not someone walking off. */
	const counted = (dot: Dot) => dot.fading !== 'out' && !dot.going;
	/** Every one there is, kept out of the way of the page's reactivity: they change every frame. */
	const live = new Map<number, Dot>();
	/** Those fading in or out, drawn as circles of their own. */
	let fades = $state<{ id: number; out: boolean }[]>([]);
	/** Whether the first of them have come: the path fades in with them. */
	let come = $state(false);
	let path = $state<SVGPathElement>();
	let made = 0;
	let changeAt = 0;

	const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

	/**
	 * Bring how many there are towards how many there should be. The first
	 * time, or `all` (when nothing moves), at once; after that, one at a time,
	 * coming in from the floor's edge or fading where it is.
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
		if (staying.length < want) {
			for (let n = 0; n < many; n++) {
				const id = ++made;
				// The first are anywhere, part way across a cell; later ones come in from the edge.
				const at = first || all ? pick(cells) : pick(edges);
				const since = first ? Math.random() * PACE[0] : 0;
				const fading = first || all ? null : 'in';
				live.set(id, { roamer: setOff(lanes, at, now - since, Math.random), fading });
				if (fading) {
					fades = [...fades, { id, out: false }];
					setTimeout(() => settle(id), FADE);
				}
			}
			come = true;
		} else {
			for (let n = 0; n < many; n++) {
				const [id, dot] = staying.splice(Math.floor(Math.random() * staying.length), 1)[0];
				if (all) {
					drop(id);
					continue;
				}
				dot.fading = 'out';
				fades = [...fades.filter((fade) => fade.id !== id), { id, out: true }];
				setTimeout(() => drop(id), FADE);
			}
		}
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
		live.delete(id);
		fades = fades.filter((fade) => fade.id !== id);
	}

	/** Everyone where they are at a moment: the walkers as one path, those fading each on its own. */
	function draw(now: number) {
		let d = '';
		for (const dot of live.values()) {
			const at = whereAt(lanes, dot.roamer, now);
			if (dot.fading) {
				dot.node?.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
			} else {
				d += `M${(at.x - R).toFixed(1)} ${at.y.toFixed(1)}${ring}`;
			}
		}
		path?.setAttribute('d', d);
	}

	/** A fading circle's element, once drawn: put where it is at once, so it does not show at the corner first. */
	const seat = (id: number) => (node: SVGCircleElement) => {
		const dot = live.get(id);
		if (dot) {
			dot.node = node;
			const at = whereAt(lanes, dot.roamer, performance.now());
			node.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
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
			const now = performance.now();
			balance(now, true);
			draw(now);
		});
	});

	// Moving: each frame, everyone a little further on.
	$effect(() => {
		if (still()) return;
		let frame = 0;
		let last = -Infinity;
		const step = (now: number) => {
			frame = requestAnimationFrame(step);
			if (now - last < FRAME) return;
			last = now;
			balance(now, false);
			for (const dot of live.values()) dot.roamer = catchUp(lanes, dot.roamer, now, Math.random);
			draw(now);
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
		lane: { x: number; y: number };
		way: 'in' | 'out';
		/** For someone leaving: the circle that walks off once the disc has shrunk into it. */
		then?: Roamer;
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

	/** Every disc on the floor, by whose it is. */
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
	function take(point: { x: number; y: number }) {
		const now = performance.now();
		const staying = [...live.entries()].filter(([, dot]) => counted(dot));
		const i = nearestOf(
			lanes,
			staying.map(([, dot]) => dot.roamer),
			point,
			now
		);
		if (i < 0) return null;
		const [id, dot] = staying[i];
		const at = whereAt(lanes, dot.roamer, now);
		drop(id);
		return at;
	}

	/**
	 * Fly a circle in for each newcomer: their discs held out of sight first,
	 * then, once the rooms have drawn them, each measured where it is and a
	 * circle sent from nearest it. Where their disc can't be found (a room too
	 * full to show it), it goes to the count of the rest.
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
		const then = walkOff(lanes, cell, 0, Math.random);
		const lane = whereAt(lanes, then, 0);
		ghosts = [...ghosts, { key: `${person.key} going`, person, disc, lane, way: 'out', then }];
	}

	/** The disc has shrunk into its circle: it walks to the floor's edge, and fades there. */
	function walkAway(ghost: Ghost) {
		ghosts = ghosts.filter((g) => g.key !== ghost.key);
		if (!ghost.then) return;
		const now = performance.now();
		const roamer = { ...ghost.then, start: now };
		const id = ++made;
		live.set(id, { roamer, fading: null, going: true });
		setTimeout(
			() => {
				const dot = live.get(id);
				if (!dot) return;
				dot.fading = 'out';
				fades = [...fades, { id, out: true }];
				setTimeout(() => drop(id), FADE);
			},
			offAt(roamer) - now
		);
	}

	/**
	 * The flight between a circle's place and size and a disc's, over a
	 * little under a second, a little longer the further it goes. Coming in,
	 * the circle firms up as it grows, then fades as the disc comes up
	 * through it; going, the same played backwards, gathering speed.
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
	/* The whole floor, under everything on it. */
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
