<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		easeCubicOut,
		select,
		zoom as zoomBehavior,
		zoomIdentity,
		type ZoomBehavior,
		type ZoomTransform
	} from 'd3';
	import { access, building, locked } from '#lib/atproto/access.svelte.ts';
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { watching } from '#lib/news/watch.svelte.ts';
	import { news } from '#lib/news/news.svelte.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import {
		CELL,
		FLOOR,
		isClosed,
		roomById,
		roomForPath,
		ROOMS,
		doorsOf,
		placesIn,
		type Room,
		type RoomId
	} from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { rise, still, swap } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { travels } from '#lib/ui/travel.ts';
	import Around from './Around.svelte';
	import Centre from './Centre.svelte';
	import {
		beside,
		beyond,
		bounds,
		boxOf,
		focus,
		frame,
		hallSpots,
		inset,
		middleOf,
		near,
		nearestTo,
		onScreen,
		READABLE,
		resting,
		scaled,
		settle,
		type Box,
		type Insets,
		type Thing,
		type Transform
	} from './geometry.ts';
	import { AT_REST, CARRY, give, pulled, speedOf, type Sample, type Speed } from './glide.ts';
	import Inspector from './Inspector.svelte';
	import { press, WANDER } from './press.ts';
	import Pulls from './Pulls.svelte';
	import Roamers from './Roamers.svelte';
	import RoomTile from './RoomTile.svelte';
	import { seek } from './seek.svelte.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';

	/**
	 * Home: every room a rectangle on one grid, the site's mark in the square
	 * in the middle of them, and everyone who is around a disc, in the room
	 * they are in or in the halls beside the mark. In the code this canvas is
	 * the floor. It has the whole window: the site's tools float over its top
	 * corners (src/lib/ui/Header.svelte) and its own over its bottom ones. It
	 * pans by dragging and zooms by wheel, pinch or the buttons (d3-zoom, as
	 * the Map room does).
	 *
	 * A window that can show the whole floor at a size that can be read opens
	 * on all of it, and the floor is free: let go, it glides a little and
	 * stops. One that cannot, a phone's, opens on the mark and the rooms
	 * round it, and comes to rest on a room or the mark wherever it is let
	 * go. Someone who has asked for less motion gets a floor that stops where
	 * it is left.
	 *
	 * Where things go is worked out in geometry.ts, how the floor glides in
	 * glide.ts and what is a press in press.ts. Inspector.svelte says what is
	 * picked, Pulls.svelte points to rooms off the screen with something new
	 * in them, and Roamers.svelte has the circles that walk between the rooms.
	 */

	/** How far out and in the floor goes: out as a multiple of the zoom that fits it, in as a plain scale. */
	const MIN_ZOOM = 0.6;
	const MAX_ZOOM = 3;
	/**
	 * The wheel: how large a turn is a notch of a mouse's wheel and not one of
	 * a trackpad's stream of small ones, as a power of two the floor's size
	 * changes by, and about how long the floor takes over each, in milliseconds.
	 */
	const NOTCH = 0.09;
	const EASY = 55;
	const CLOSE = 18;
	/** How near the size the window opens at a floor has to be let go, as a share of it, to be drawn to that size. */
	const NEAR_HOME = 0.15;
	/** The card beside what is picked: how wide it is, how far from the thing it stands, and how far from the window's edge. */
	const CARD = 320;
	const GAP = 14;
	const MARGIN = 12;
	/** On a phone, how far the buttons over the floor's lower part stand above it: their height and the gap under them. */
	const PHONE_BUTTONS = 52;

	let size = $state({ w: 0, h: 0 });
	/** How much of the floor's head and foot is covered: by the tools, a phone's status bar and dock, and the sheet. */
	let covered = $state<Insets>({ top: 0, bottom: 0 });
	let t = $state<Transform>({ k: 1, x: 0, y: 0 });
	// One thing is picked at a time: a room, or a person.
	let roomId = $state<RoomId | null>(null);
	let personKey = $state<string | null>(null);
	let entering = $state<RoomId | null>(null);
	/** How tall the card is, so it can be kept inside the window. */
	let cardH = $state(0);

	let box: HTMLDivElement | undefined;
	let lower: HTMLDivElement | undefined;
	let zoom: ZoomBehavior<HTMLDivElement, unknown> | undefined;
	/**
	 * Which of its two set views the window is in, until something moves it:
	 * `home`, the one it opens on, or `whole`, where Fit all puts it. In a
	 * window that can show the whole floor the two are the same. While it is
	 * in one, a resize sets it there again.
	 */
	let placed = $state<'home' | 'whole' | null>('home');
	// Which it was in before something was picked: putting that down goes back to it.
	let wasPlaced: 'home' | 'whole' | null = null;
	// Where the window was last set, so a move that is already under way is not started again.
	let placedAt: Transform | null = null;
	// The window and what covers it, as they were when the floor was last set in them: a change of window is told from a change of view by it.
	let sizedFor = '';
	/**
	 * What the window opens round, where it shows only part of the floor: the
	 * room someone has just come out of, or whatever they last put down. With
	 * neither, the floor's heart.
	 */
	let about = $state<Box | null>(null);

	const ready = $derived(size.w > 0 && size.h > 0);
	const whole: Box = { x: 0, y: 0, w: FLOOR.cols * CELL, h: FLOOR.rows * CELL };
	// The floor without half of the clear cell round it: the tools it is set between keep it off the window's edges already.
	const rooms = inset(whole, CELL / 2);
	const heart = boxOf(FLOOR.heart);
	const fit = $derived(frame(rooms, Math.max(size.w, 1), size.h, 0, covered));
	/** Whether the window is too small to show the whole floor at a size that can be read. */
	const snug = $derived(fit.k < READABLE);
	const home = $derived(
		snug ? near(rooms, heart, about ?? heart, Math.max(size.w, 1), size.h, covered) : fit
	);
	/** Whether the whole floor is what the window is set on. */
	const allSeen = $derived(placed === 'whole' || (placed === 'home' && !snug));
	const minK = $derived(Math.min(fit.k * MIN_ZOOM, MAX_ZOOM));

	const people = $derived(presence.people);
	/** Who is flying in just now, as a circle turning into them: their own discs wait out of sight till it lands. */
	let arriving = $state<ReadonlySet<string>>(new Set());
	const hall = $derived(people.filter((p) => p.place === 'floor'));
	const spots = $derived(hallSpots(FLOOR.halls, hall.length));

	const pickedRoom = $derived(ROOMS.find((r) => r.id === roomId) ?? null);
	const pickedPerson = $derived(people.find((p) => p.key === personKey) ?? null);
	const picked = $derived(pickedRoom !== null || pickedPerson !== null);
	// Someone picked who leaves is put down, so their card doesn't open by itself when they come back.
	$effect(() => {
		if (personKey !== null && !pickedPerson) personKey = null;
	});
	const now = $derived(access());
	const checking = $derived(now.kind === 'checking');
	const outside = $derived(now.kind !== 'member');
	const counts = $derived(news.byRoom);
	/** What is new behind a tile: in its room and in the rooms inside that one, less any that is shut. */
	const fresh = (room: Room, pulls = false) =>
		placesIn(room.id).reduce((sum, id) => {
			const there = roomById(id)!;
			return locked(there) || (pulls && !watching.pullsTo(id)) ? sum : sum + (counts[id] ?? 0);
		}, 0);
	/** The rooms Home points the way to when they are off the screen: those with something new, that the member watches. */
	const newsy = $derived(
		ROOMS.map((room) => ({ room, count: fresh(room, true) })).filter(({ count }) => count > 0)
	);

	function placeOf(person: Person): Box | null {
		const room = roomById(person.place);
		if (room) return boxOf(room.cells);
		const spot = spots[hall.findIndex((p) => p.key === person.key)];
		return spot ? { x: spot.x - 30, y: spot.y - 15, w: 60, h: 48 } : null;
	}

	/** What is picked, as a rectangle of the floor. */
	const thing = $derived(
		pickedRoom ? boxOf(pickedRoom.cells) : pickedPerson ? placeOf(pickedPerson) : null
	);
	const card = $derived(
		thing && !display.phone && !entering
			? beside(onScreen(thing, t), { w: CARD, h: cardH }, size.w, size.h, GAP, MARGIN, covered)
			: null
	);

	type Extent = [[number, number], [number, number]];
	type Constrain = (
		transform: ZoomTransform,
		extent: Extent,
		translateExtent: Extent
	) => ZoomTransform;

	/** Everything the window can come to rest on: the mark, and the rooms. */
	const things: Thing[] = [
		{ id: 'centre', box: boxOf(FLOOR.centre) },
		...ROOMS.map((room) => ({ id: room.id as string, box: boxOf(room.cells) }))
	];
	const thingBy = (id: string) => things.find((thing) => thing.id === id) ?? things[0];
	/**
	 * Which of them the window is facing, where it shows part of the floor:
	 * the one under its middle while it is dragged, and the one it came to
	 * rest on after. Null is the mark.
	 */
	let facing = $state<string | null>(null);
	/** The one that is drawn standing forward. */
	const lit = $derived(snug && !allSeen && !picked ? (facing ?? 'centre') : null);
	/** Whether the window comes to rest on things: it shows part of the floor, and nothing is picked. */
	const rests = () => snug && !picked;
	const faced = (at: Transform) => resting(rooms, things, at, size.w, size.h, covered).thing;

	/** Which of the floor's own moves is under way, counted, or 0 when none is. */
	let moving = 0;
	let moves = 0;
	/** The frame a glide is waiting for, and the frame the wheel's zoom is: 0 when there is none. */
	let gliding = 0;
	let wheeling = 0;
	/** Whether the glide under way began with the floor being let go, and not with a button or a key. */
	let thrown = false;
	/** Where the wheel is taking the floor's size, round which point of the window, and how quickly. */
	let wheel: { k: number; x: number; y: number; over: number } | null = null;
	/** The wait, once the wheel has stopped, before the floor is let go. */
	let lull: ReturnType<typeof setTimeout> | undefined;
	/** The limits d3 keeps a transform in by itself, which a window that shows the whole floor still uses. */
	let hard: Constrain | undefined;
	const FAR: Extent = [
		[-whole.w * 0.5, -whole.h * 0.5],
		[whole.w * 1.5, whole.h * 1.5]
	];

	const put = (to: Transform) => {
		if (box && zoom) {
			select(box).call(zoom.transform, zoomIdentity.translate(to.x, to.y).scale(to.k));
		}
	};

	/** Stop whatever is moving the floor by itself, and say whether it was on its way from being thrown. */
	function halt(): boolean {
		const was = gliding !== 0 || wheeling !== 0;
		const flying = gliding !== 0 && thrown;
		cancelAnimationFrame(gliding);
		cancelAnimationFrame(wheeling);
		clearTimeout(lull);
		gliding = wheeling = 0;
		wheel = null;
		thrown = false;
		if (was) moving = 0;
		return flying;
	}

	/** Take the floor somewhere in a set time, as a press of a button does. */
	function moveTo(to: Transform, ms = 0, then?: () => void) {
		halt();
		if (!box || !zoom) return then?.();
		const target = zoomIdentity.translate(to.x, to.y).scale(to.k);
		if (ms && !still()) {
			const mine = (moving = ++moves);
			const move = select(box)
				.transition()
				.duration(ms)
				.ease(easeCubicOut)
				.call(zoom.transform, target);
			move.on('end.moving interrupt.moving cancel.moving', () => {
				if (moving === mine) moving = 0;
			});
			// Stopped on the way (a turn of the wheel, another press), it counts as arrived.
			if (then) move.on('end.then interrupt.then cancel.then', then);
		} else {
			select(box).call(zoom.transform, target);
			then?.();
		}
	}

	const sameView = (a: Transform, b: Transform) =>
		Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.k - b.k) < 0.0005;

	/**
	 * Let the floor go somewhere by itself, from the speed it was let go at
	 * (glide.ts). It takes as long as it takes, and a finger put down stops it.
	 */
	function glideTo(to: Transform, speed: Speed = AT_REST, then?: () => void) {
		halt();
		if (!box || !zoom) return then?.();
		const from = { k: t.k, x: t.x, y: t.y };
		if (still() || (sameView(from, to) && !speed.x && !speed.y)) {
			if (from.k !== to.k || from.x !== to.x || from.y !== to.y) put(to);
			return then?.();
		}
		const mine = (moving = ++moves);
		const began = performance.now();
		let last = from;
		const step = (now: number) => {
			const ms = Math.max(0, now - began);
			const at = {
				k: pulled(from.k, to.k, 0, ms),
				x: pulled(from.x, to.x, speed.x, ms),
				y: pulled(from.y, to.y, speed.y, ms)
			};
			// There, once it is on the spot and no longer moving: one thrown hard passes the spot on its way back to it.
			const slow = Math.abs(at.x - last.x) < 0.3 && Math.abs(at.y - last.y) < 0.3;
			const there = ms > 1500 || (ms > 60 && slow && sameView(at, to));
			last = at;
			put(there ? to : at);
			if (!there) return void (gliding = requestAnimationFrame(step));
			gliding = 0;
			thrown = false;
			if (moving === mine) moving = 0;
			then?.();
		};
		gliding = requestAnimationFrame(step);
	}

	/** A transform kept inside the limits of a window that shows the whole floor. */
	function held(to: Transform): Transform {
		if (!hard) return to;
		const kept = hard(
			zoomIdentity.translate(to.x, to.y).scale(to.k),
			[
				[0, 0],
				[size.w, size.h]
			],
			FAR
		);
		return { k: kept.k, x: kept.x, y: kept.y };
	}

	/**
	 * Bring the window to rest on a thing, from where it is headed. At or near
	 * the size the window opens at, that is the view it opens on again, round
	 * that thing. At any other it is wherever takes least moving (`settle`).
	 */
	function land(thing: Thing, ahead: Transform, speed: Speed = AT_REST) {
		facing = thing.id;
		if (Math.abs(ahead.k / home.k - 1) >= NEAR_HOME) {
			return glideTo(settle(rooms, thing.box, ahead, size.w, size.h, covered), speed);
		}
		const round = thing.id === 'centre' ? null : thing.box;
		const opens = near(rooms, heart, round ?? heart, Math.max(size.w, 1), size.h, covered);
		glideTo(opens, speed, () => {
			about = round;
			placed = 'home';
			placedAt = home;
		});
	}

	/**
	 * Bring a window that shows part of the floor to rest: on the whole floor
	 * if it has been drawn back that far, and otherwise on what it is facing.
	 */
	function rest(ahead: Transform, speed: Speed = AT_REST) {
		if (ahead.k <= fit.k * 1.12) {
			facing = null;
			return glideTo(fit, speed, () => {
				placed = 'whole';
				placedAt = fit;
			});
		}
		land(faced(ahead), ahead, speed);
	}

	/** The floor has been let go, moving at `speed`. */
	function release(speed: Speed) {
		if (!box || !zoom || !ready || still()) return;
		const ahead = { k: t.k, x: t.x + speed.x * CARRY, y: t.y + speed.y * CARRY };
		if (rests()) rest(ahead, speed);
		else if (Math.hypot(speed.x, speed.y) >= 0.12) glideTo(held(ahead), speed);
		thrown = gliding !== 0;
	}

	/**
	 * How much of the floor is covered, as the page is laid out now. The foot
	 * is the lower part's height. The head is its scroll margin, which the
	 * stylesheet sets for this alone, so the browser works out the lengths.
	 */
	function coveredNow(): Insets {
		if (!lower) return { top: 0, bottom: 0 };
		return {
			top: parseFloat(getComputedStyle(lower).scrollMarginTop) || 0,
			bottom: lower.offsetHeight
		};
	}

	/** What a picked thing is centred in: what is clear, less the room the card takes beside it in a wide window. */
	const around = (): Insets =>
		display.phone ? coveredNow() : { ...coveredNow(), right: CARD + GAP + MARGIN };

	function lowerPart(node: HTMLDivElement) {
		lower = node;
		const measure = () => {
			const here = coveredNow();
			if (here.top !== covered.top || here.bottom !== covered.bottom) covered = here;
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
		/** Where the floor has been over the last moments of a drag, for how fast it is let go. */
		let samples: Sample[] = [];
		/** When a finger last caught the floor on its way somewhere: lifting that finger is no press. */
		let caught = 0;
		/** Whether the mouse is pressing or dragging, and how the floor stood when it went down (press.ts). */
		const pressing = press<{ at: Transform; placed: typeof placed; facing: string | null }>();
		zoom = zoomBehavior<HTMLDivElement, unknown>()
			.filter((event: Event) => !(event as MouseEvent).button)
			.clickDistance(WANDER)
			.on('start', (event) => {
				const source = event.sourceEvent;
				if (!source) return;
				if (halt()) caught = performance.now();
				samples = [];
				pressing.start(source, { at: t, placed, facing });
			})
			.on('zoom', (event) => {
				const { k, x, y } = event.transform;
				const source = event.sourceEvent;
				if (source) {
					pressing.move(source);
					placed = null;
					samples.push({ at: performance.now(), x, y, k });
					if (samples.length > 24) samples.shift();
					if (rests()) facing = faced({ k, x, y }).id;
				}
				t = { k, x, y };
			})
			.on('end', (event) => {
				if (!event.sourceEvent) return;
				const pressed = pressing.end();
				if (pressed) {
					// A press that wandered a little moved nothing: the floor is put back, and let go as from a still press.
					put(pressed.at);
					placed = pressed.placed;
					facing = pressed.facing;
					return release(AT_REST);
				}
				release(speedOf(samples, performance.now()));
			});
		/*
		 * Where the window comes to rest on things, the floor's edges are soft:
		 * pulled past one, it gives, and goes back when it is let go. A way the
		 * window already sees the whole floor it does not move at all, so a
		 * drag across an upright phone stays level. Everywhere else d3's own
		 * limits hold.
		 */
		hard = zoom.constrain();
		zoom.constrain((transform: ZoomTransform, extent, translateExtent) => {
			if (!hard || !rests()) return hard ? hard(transform, extent, translateExtent) : transform;
			const may = bounds(rooms, transform.k, size.w, size.h, covered);
			const calm = still();
			const soft = (value: number, [min, max]: [number, number], span: number) => {
				const firm = calm || min === max;
				return value < min
					? min + (firm ? 0 : give(value - min, span))
					: value > max
						? max + (firm ? 0 : give(value - max, span))
						: value;
			};
			const x = soft(transform.x, may.x, size.w);
			const y = soft(transform.y, may.y, size.h);
			return x === transform.x && y === transform.y
				? transform
				: zoomIdentity.translate(x, y).scale(transform.k);
		});
		// A double click is two picks, not a zoom, and the wheel is taken in hand below.
		select(node).call(zoom).on('dblclick.zoom', null).on('wheel.zoom', null);
		/*
		 * The wheel. Each turn sets where the floor's size is going, and the
		 * floor is brought there over a few frames, so a mouse's wheel zooms it
		 * smoothly and not a notch at a time. A trackpad's stream is smooth
		 * already, so the floor keeps close behind it. The measure of a turn is
		 * d3's.
		 */
		const turn = (event: WheelEvent) => {
			if (!zoom) return;
			event.preventDefault();
			const by =
				-event.deltaY *
				(event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002) *
				(event.ctrlKey ? 10 : 1);
			const edge = node.getBoundingClientRect();
			const k = Math.max(minK, Math.min(MAX_ZOOM, (wheel?.k ?? t.k) * 2 ** by));
			if (!wheel) halt();
			clearTimeout(lull);
			select(node).interrupt();
			const over = event.ctrlKey || Math.abs(by) < NOTCH ? CLOSE : EASY;
			wheel = { k, x: event.clientX - edge.left, y: event.clientY - edge.top, over };
			placed = null;
			if (still()) {
				select(node).call(zoom.scaleTo, k, [wheel.x, wheel.y]);
				wheel = null;
				return;
			}
			if (wheeling) return;
			moving = ++moves;
			let then = performance.now();
			const step = (now: number) => {
				if (!wheel || !zoom) return void (wheeling = 0);
				const share = 1 - Math.exp(-Math.max(0, now - then) / wheel.over);
				then = now;
				const next = t.k * (wheel.k / t.k) ** share;
				const there = Math.abs(next / wheel.k - 1) < 0.002;
				select(node).call(zoom.scaleTo, there ? wheel.k : next, [wheel.x, wheel.y]);
				if (rests()) facing = faced(t).id;
				if (!there) return void (wheeling = requestAnimationFrame(step));
				wheeling = 0;
				wheel = null;
				moving = 0;
				lull = setTimeout(() => release(AT_REST), 140);
			};
			wheeling = requestAnimationFrame(step);
		};
		node.addEventListener('wheel', turn, { passive: false });
		// A press that only stopped the floor moving goes no further.
		const swallow = (event: MouseEvent) => {
			if (performance.now() - caught < 500) {
				event.stopPropagation();
				event.preventDefault();
			}
			caught = 0;
		};
		node.addEventListener('click', swallow, true);
		/*
		 * The floor is moved by its transform and never by scrolling, but a
		 * browser scrolls it all the same to show whatever takes the focus: a
		 * room off the edge of the window, reached with Tab. That scroll is
		 * taken back and made a move of the floor. It is only taken back while
		 * the floor is on its way somewhere, and where the window comes to rest
		 * on things, since `onfocusin` moves it then.
		 */
		const unscroll = () => {
			const dx = node.scrollLeft;
			const dy = node.scrollTop;
			if (!dx && !dy) return;
			node.scrollLeft = node.scrollTop = 0;
			if (!zoom || moving || (rests() && !allSeen)) return;
			placed = null;
			select(node).call(zoom.translateBy, -dx / t.k, -dy / t.k);
		};
		node.addEventListener('scroll', unscroll);
		return () => {
			halt();
			watcher.disconnect();
			node.removeEventListener('scroll', unscroll);
			node.removeEventListener('wheel', turn);
			node.removeEventListener('click', swallow, true);
			select(node).on('.zoom', null);
			box = zoom = hard = undefined;
		};
	}

	// The window changed, or what it opens round did: the limits follow, and a window still in one of its set views is set there again.
	$effect(() => {
		if (!zoom || !ready) return;
		zoom
			.extent([
				[0, 0],
				[size.w, size.h]
			])
			.scaleExtent([minK, MAX_ZOOM])
			.translateExtent(FAR);
		const to = placed === 'whole' ? fit : placed === 'home' ? home : null;
		const sized = `${size.w} ${size.h} ${covered.top} ${covered.bottom}`;
		untrack(() => {
			const resized = sized !== sizedFor;
			sizedFor = sized;
			if (!to) {
				// Left somewhere of its own, a window that rests on things stays on the one it was facing.
				if (resized && rests() && facing && !allSeen) land(thingBy(facing), t);
				return;
			}
			if (placedAt && placedAt.k === to.k && placedAt.x === to.x && placedAt.y === to.y) return;
			placedAt = to;
			moveTo(to);
		});
	});

	/**
	 * Coming out of a room, a window that shows part of the floor opens beside
	 * that room, whose tile the page they left closes onto (src/lib/ui/travel.ts).
	 */
	afterNavigate(({ from }) => {
		const room = from && roomForPath(from.url.pathname);
		if (!room || isClosed(room) || placed !== 'home') return;
		about = boxOf(room.cells);
		// A room inside another has that one's tile.
		facing = room.parent ?? room.id;
	});

	function place(which: 'home' | 'whole', ms = 0) {
		placed = which;
		placedAt = which === 'whole' ? fit : home;
		moveTo(placedAt, ms);
	}

	/** Zoom by a step, about the middle of what is clear. */
	function zoomBy(factor: number) {
		if (!box || !zoom) return;
		placed = null;
		const k = Math.max(minK, Math.min(MAX_ZOOM, t.k * factor));
		const to = scaled(t, k, middleOf(size.w, size.h, covered));
		if (rests()) rest(to);
		else glideTo(held(to));
	}

	/** A pull at the window's edge was pressed: its room is brought into view. */
	function toward(id: RoomId) {
		if (!box || !zoom || !ready) return;
		const thing = thingBy(id);
		if (rests()) return land(thing, t);
		placed = null;
		glideTo(held(settle(rooms, thing.box, t, size.w, size.h, covered)));
	}

	function fitAll() {
		facing = null;
		place('whole', 380);
	}

	/** Back in from the whole floor, to the middle of it, in a window that opens on a part. */
	function comeIn() {
		about = null;
		facing = null;
		place('home', 380);
	}

	async function pickRoom(room: Room) {
		if (roomId === room.id) return enter(room);
		if (!picked) wasPlaced = placed;
		roomId = room.id;
		personKey = null;
		placed = null;
		facing = room.id;
		// On a phone the sheet is over the floor by now: the room goes to the middle of what it leaves.
		await tick();
		moveTo(focus(boxOf(room.cells), size.w, size.h, t, 0.56, MAX_ZOOM, around()), 420);
	}

	async function pickPerson(person: Person) {
		if (!picked) wasPlaced = placed;
		personKey = person.key;
		roomId = null;
		// Where they are is brought into view, at the zoom the floor is at, if it is not in view already.
		await tick();
		const where = placeOf(person);
		if (!where) return;
		const clear = around();
		const seen = onScreen(where, t);
		const inView =
			seen.x >= 0 &&
			seen.y >= clear.top &&
			seen.x + seen.w <= size.w - (clear.right ?? 0) &&
			seen.y + seen.h <= size.h - clear.bottom;
		if (inView) return;
		placed = null;
		moveTo(focus(where, size.w, size.h, t, 0.56, t.k, clear), 420);
	}

	/**
	 * Someone looked for from the minimap or the overview who is between rooms
	 * is pointed out here (seek.svelte.ts). Someone in a room is looked for on
	 * that room's page instead.
	 */
	$effect(() => {
		const did = seek.did;
		if (!did || !ready) return;
		const person = people.find((p) => p.did === did && p.place === 'floor');
		if (!person) return;
		untrack(() => {
			seek.found();
			void pickPerson(person);
		});
	});

	/**
	 * Put down what was picked. If the pick started from one of the window's
	 * set views, it goes back to it, except where the window shows part of
	 * the floor: there it goes to the view it opens on, by what was put down.
	 * The whole floor on a phone is for finding a room, and it has been found.
	 */
	function clear() {
		if (!picked) return;
		const was = thing;
		const back = wasPlaced;
		roomId = personKey = null;
		wasPlaced = null;
		if (!back || placed) return;
		// Once the sheet has gone, so the floor is set in the screen it leaves.
		void tick().then(() => {
			covered = coveredNow();
			if (snug) {
				about = was;
				facing = was ? nearestTo(things, { x: was.x + was.w / 2, y: was.y + was.h / 2 }).id : null;
			}
			place(snug ? 'home' : back, 380);
		});
	}

	/**
	 * Go in. Where the browser can open the room's page out of its tile
	 * (src/lib/ui/travel.ts), that is the move. Otherwise the room grows to
	 * fill the window first.
	 */
	function enter(room: Room) {
		if (entering) return;
		if (travels()) return void goto(resolve(room.path));
		entering = room.id;
		roomId = room.id;
		personKey = null;
		moveTo(frame(boxOf(room.cells), size.w, size.h), 340, () => goto(resolve(room.path)));
	}

	/** The floor's own keys work from the card too, so Escape closes it wherever the focus is. */
	function onescape(event: KeyboardEvent) {
		if (event.key === 'Escape' && picked && !event.defaultPrevented) clear();
	}

	// The floor's keys are its own on Home: the site's shortcuts leave them alone (src/lib/keys).
	$effect(() => keys.claim('home'));

	const WAYS: Record<string, [number, number]> = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1]
	};

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && picked) return clear();
		if (!box || !zoom || event.target !== event.currentTarget) return;
		const way = WAYS[event.key];
		if (way) {
			event.preventDefault();
			if (rests() && !allSeen) {
				const next = beyond(things, thingBy(facing ?? 'centre'), way[0], way[1]);
				if (next) land(next, t);
				return;
			}
			halt();
			placed = null;
			const step = 80 / t.k;
			select(box).call(zoom.translateBy, -way[0] * step, -way[1] * step);
		} else if (event.key === '+' || event.key === '=') zoomBy(1.25);
		else if (event.key === '-') zoomBy(0.8);
		else if (event.key === '0') {
			facing = null;
			place('whole');
		}
	}

	/**
	 * Where the window rests on things, it goes to a room reached with Tab.
	 * The people in the halls are beside the mark.
	 */
	function onfocusin(event: FocusEvent) {
		const target = event.target as HTMLElement;
		if (!rests() || allSeen || !target.matches(':focus-visible')) return;
		const id =
			target.closest<HTMLElement>('.tile')?.dataset.room ??
			(target.closest('.centre, .walker') ? 'centre' : null);
		if (id && id !== lit) land(thingBy(id), t);
	}

	// The finer lines thin out as the cells get small, so a zoomed-out floor is not a grey mat.
	const fine = $derived(Math.max(0, Math.min(1, (CELL * t.k - 9) / 9)));
</script>

<!-- What is said about a room or a person, or, with neither, to someone who is not in the group. -->
{#snippet says(room: Room | null, person: Person | null)}
	{#key room?.id ?? person?.key ?? ''}
		<div class="says" in:swap out:swap>
			<Inspector
				{room}
				{person}
				onroom={pickRoom}
				onperson={pickPerson}
				onenter={enter}
				onclose={clear}
			/>
		</div>
	{/key}
{/snippet}

<div class="page" data-picked={picked ? '' : undefined}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class="floor"
		data-entering={entering ? '' : undefined}
		role="group"
		aria-label="Home: every room, and who is where. Arrow keys move it, plus and minus zoom, zero fits it."
		tabindex="0"
		style:--gs="{CELL * t.k}px"
		style:--k={t.k}
		style:--gx="{t.x}px"
		style:--gy="{t.y}px"
		style:--fine={fine}
		style:--home-k={home.k}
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
			{onfocusin}
		>
			<Roamers {people} known={presence.known} quiet={entering !== null} bind:arriving />

			<Centre cells={FLOOR.centre} facing={lit === 'centre'} />

			{#each ROOMS as room (room.id)}
				<div class="slot" data-entering={entering === room.id ? '' : undefined}>
					<RoomTile
						{room}
						cells={room.cells}
						people={people.filter((p) => placesIn(room.id).includes(p.place as RoomId))}
						picked={pickedRoom?.id === room.id}
						facing={lit === room.id}
						locked={locked(room)}
						building={building(room)}
						unseen={outside}
						pending={checking}
						looking={!presence.known}
						inner={doorsOf(room.id)}
						news={fresh(room)}
						{arriving}
						toured={guide.on
							? guide.nextRoom && placesIn(room.id).includes(guide.nextRoom)
								? 'next'
								: guide.seen.has(room.id)
									? 'seen'
									: null
							: null}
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
					data-seat={person.key}
					data-arriving={arriving.has(person.key) || undefined}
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

	<!--
	  On a phone the buttons that stand over the lower part are no part of its
	  height, so the pulls keep above them too.
	-->
	{#if ready && !entering && newsy.length}
		<Pulls
			rooms={newsy}
			{t}
			width={size.w}
			height={size.h}
			insets={{
				top: covered.top,
				bottom: covered.bottom + (display.phone ? PHONE_BUTTONS : 0)
			}}
			onpull={toward}
		/>
	{/if}

	{#if card}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<aside
			class="card"
			aria-label="Details"
			data-side={card.side}
			data-notch={card.notch === null ? undefined : ''}
			style:translate="{Math.round(card.x)}px {Math.round(card.y)}px"
			style:--notch="{card.notch ?? 0}px"
			bind:offsetHeight={cardH}
			onkeydown={onescape}
			in:rise={{ y: 0 }}
		>
			<div class="card-body" {@attach fades}>{@render says(pickedRoom, pickedPerson)}</div>
		</aside>
	{/if}

	<!-- The floor's own tools, over its foot. -->
	<div class="lower" {@attach lowerPart}>
		<div
			class="controls"
			role="group"
			aria-label="Zoom"
			data-opening={(placed === 'home' && !about) || undefined}
		>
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
			{#if display.phone && allSeen}
				<button class="btn" data-size="small" type="button" onclick={comeIn}>Zoom in</button>
			{:else}
				<button class="btn" data-size="small" type="button" onclick={fitAll}>Fit all</button>
			{/if}
		</div>

		{#if display.phone}
			<!-- A member has the floor to themselves until they pick something, and so does someone not known yet. -->
			{#if picked || (outside && !checking)}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<aside class="sheet" aria-label="Details" onkeydown={onescape}>
					<div class="card-body" {@attach fades}>{@render says(pickedRoom, pickedPerson)}</div>
				</aside>
			{/if}
			{#if now.kind === 'member'}
				<div class="around">
					<Around {people} onperson={pickPerson} />
				</div>
			{/if}
		{:else if now.kind === 'member'}
			<Around {people} onperson={pickPerson} />
		{:else if !checking}
			<aside class="note" aria-label="About this place">{@render says(null, null)}</aside>
		{/if}
	</div>
</div>

<style>
	/* The whole window: the page is pulled up under the strip the site's tools stand in. */
	.page {
		position: relative;
		height: var(--window-h);
		margin-top: calc(var(--bar-h) * -1);
		overflow: clip;
	}

	.floor {
		position: absolute;
		inset: 0;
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
		/*
		 * The tiles' small print is written larger where the floor opens small,
		 * so it is as large in a phone as in a wide window. It goes by the size
		 * the floor opens at, so nothing is set again while it is being zoomed.
		 */
		--status-size: clamp(14px, 11px / var(--home-k, 1), 21px);
	}

	.slot {
		display: contents;
	}

	/* Going in: the other rooms, the mark and the halls step back as the one room grows. */
	.floor[data-entering] .slot:not([data-entering]) :global(.tile),
	.floor[data-entering] :global(.centre),
	.floor[data-entering] :global(.roam),
	.floor[data-entering] .walker {
		opacity: 0;
	}

	/*
	 * Someone in the halls: only their disc, since a name seldom fits there.
	 * The button is larger than the disc, so a thumb finds it.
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

	/* Someone coming in: here once the circle flying in has turned into them. */
	.walker[data-arriving] {
		visibility: hidden;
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

	/* ─── The card beside what is picked ─── */

	/*
	 * Placed from the window's corner, by where the thing it describes is
	 * drawn. A notch on the edge nearest the thing points at it.
	 */
	.card {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		width: 320px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.card[data-notch]::before {
		position: absolute;
		top: calc(var(--notch) - 6px);
		width: 11px;
		height: 11px;
		content: '';
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		rotate: 45deg;
	}

	.card[data-side='right']::before {
		left: calc(-6px - var(--edge) / 2);
		border-top-color: transparent;
		border-right-color: transparent;
	}

	.card[data-side='left']::before {
		right: calc(-6px - var(--edge) / 2);
		border-bottom-color: transparent;
		border-left-color: transparent;
	}

	/* What it says now, and for a moment what it said before, stand in the one place. */
	.card-body,
	.sheet,
	.note {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
	}

	.card-body {
		position: relative;
		max-height: calc(100dvh - var(--bar-h) - 72px);
		padding: 16px 16px 18px;
		overflow: auto;
		overscroll-behavior: contain;
		border-radius: inherit;
	}

	.says {
		grid-area: 1 / 1;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}

	/* ─── The floor's own tools ─── */

	.lower {
		/* Read by the floor, so nothing is fitted under the site's tools or a status bar: it moves nothing here. */
		scroll-margin-top: calc(var(--bar-h) + var(--inset-top));
		position: absolute;
		inset: auto 0 0 0;
		z-index: 1;
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px;
		/* In a wide window --dock-space is only what the little player takes, while it is out. */
		padding: 0 var(--tool-edge) calc(var(--tool-edge) + var(--dock-space));
		pointer-events: none;
	}

	.lower > :global(*) {
		pointer-events: auto;
	}

	.controls {
		display: flex;
		gap: 4px;
	}

	.controls .btn {
		min-width: 34px;
		min-height: 34px;
		box-shadow: var(--shadow-tool);
	}

	/* A word to someone who is not in the group, in the corner where a member has who is around. */
	.note {
		max-width: min(420px, 60vw);
		padding: 10px 14px 11px;
		font-size: 0.86rem;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-tool);
	}

	.note .says {
		gap: 8px;
	}

	/*
	 * A phone: over the floor's foot, from the bottom up, the room left for the
	 * dock, the sheet when there is one, and over that a button on either side.
	 */
	@media (max-width: 760px) {
		.lower {
			flex-direction: column;
			align-items: flex-start;
			justify-content: flex-start;
			gap: 8px;
			padding: 0 var(--dock-gap) calc(var(--dock-space) + 2px);
		}

		/*
		 * Two fingers zoom a phone's floor, so one button is left, and only once
		 * the floor has been moved from where it opened. It is no part of the
		 * lower part's height, so the floor is not set again as it comes and goes.
		 */
		.controls {
			position: absolute;
			bottom: calc(100% + 8px);
			left: var(--dock-gap);
		}

		.controls .step,
		.controls[data-opening] {
			display: none;
		}

		.around {
			position: absolute;
			right: var(--dock-gap);
			bottom: calc(100% + 8px);
		}

		/*
		 * With the dock folded into the mark (src/lib/ui/dockfold.svelte.ts),
		 * and no sheet under them, both come down onto the mark's row. They are
		 * moved, not set again, so the lower part keeps its height and the floor
		 * is not fitted anew each time. The 2px more is what the lower part
		 * keeps over the dock.
		 */
		.controls {
			transition:
				translate var(--dock-move),
				left var(--dock-step);
		}

		.around {
			transition:
				translate var(--dock-move),
				right var(--dock-step);
		}

		.lower:not(:has(> .sheet)) > .controls {
			left: calc(var(--dock-gap) + var(--dock-aside-left));
			translate: 0 calc(var(--dock-drop) + 2px * var(--dock-folded));
		}

		.lower:not(:has(> .sheet)) > .around {
			right: calc(var(--dock-gap) + var(--dock-aside-right));
			translate: 0 calc(var(--dock-drop) + 2px * var(--dock-folded));
		}

		.controls .btn {
			min-height: 40px;
			box-shadow: var(--shadow-pop);
		}

		/* Like the card, the sheet keeps its edge and shadow, and what it says scrolls inside them. */
		.sheet {
			/* Read by what fills it (PresenceCard), to reach its top edge. */
			--says-top: 14px;
			align-self: stretch;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-strong);
			border-radius: var(--radius-dock);
			box-shadow: var(--shadow-pop);
			transition:
				opacity var(--motion-quick) var(--ease-soft),
				translate var(--motion-quick) var(--ease-soft);
		}

		.sheet .card-body {
			max-height: 52dvh;
			padding: 14px 16px 16px;
		}

		@starting-style {
			.sheet {
				opacity: 0;
				translate: 0 12px;
			}
		}

		.says {
			gap: 12px;
		}
	}
</style>
