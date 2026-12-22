<!--
  Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  src/components/explore/network/NetworkCanvas.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The map itself: every account a dot, as wide as it has links, coloured
  by whatever the key says, on the ground its community holds. It pans by
  dragging and zooms by wheel, pinch or the buttons (d3-zoom); zooming in
  pulls the dots apart faster than it grows them, and names more of them.

  Pointing at a dot names it and previews its links; a click picks it, and
  the owner decides what that means (`onPick`). What is picked, compared
  and spotlit all come in as props: this draws, and keeps only where the
  window is and what the pointer is on.

  With `groupsOnly` the map is on a layer about communities and never about
  one account (the blocks layer, and the day layer): no account's lines or
  names, and arrows (`flows`) from the middle of one community to the
  middle of another, in the colour of the one they start from
  (`flowColors`, or a neutral ink when the dots are coloured by something
  else), as thick as the layer says (`strength`). On the blocks layer that
  is how far the one blocks the other out of proportion; on the day layer,
  its share of the day. With a community picked (`pickedGroup`) its arrows
  run solid where they leave it and dashed where they reach it. Pointing
  at a dot lights its community.

  With `ties` the map is on one of its interaction layers: `view` is
  `tiesView`'s, the lines are ties drawn in the accent colour in three bands
  by how strong they are, and the picked account's run solid where it gave,
  dashed where it got, and heavier where both did.

  With `marks` the map is on the live layer: each mark is an interaction
  heard a moment ago, an arc from one account's dot to the other's in the
  colour of the account that made it, which draws itself in and fades over
  the seconds the owner keeps it in the list. With reduced motion it neither
  draws in nor fades: it is there until the owner lets it go. `spokes` false
  keeps an account's own links from showing when it is pointed at or picked,
  so on that layer every line is an interaction.

  `children`, if given, is drawn over the map inside its box (the live
  layer's ledger, MapLedger.svelte), and keeps out of the pointer's way only
  if its own style says so.

  With `plainWheel` false a wheel scrolls the page as usual and zooms only
  with Ctrl or ⌘, which is also what a trackpad pinch sends, and one finger
  scrolls the page past the map. With it true (the Map room, where there is
  nothing to scroll) the wheel zooms and one finger pans.
-->
<script lang="ts" module>
	export type LinksMode = 'near' | 'all' | 'none';
	export type ZoomState = { atMin: boolean; atMax: boolean };
	export type MapTip = { title: string; lines: string[]; hint?: string };
	/** An arrow from one community to another: how wide, 0 to 1, and what it says when pointed at. */
	export type MapArrow = { from: number; to: number; strength: number; title: string };
	/**
	 * An interaction from one account to another, in a colour. Without a
	 * strength it draws itself in and fades on its own (the live layer); with
	 * one, from 0 to 1, it stands at that strength and is redrawn as it
	 * changes (the replay).
	 */
	export type MapMark = { key: number; from: number; to: number; color: string; strength?: number };

	/** How far out and in the map goes, as multiples of the zoom that fits it. */
	const MIN_ZOOM = 0.6;
	const MAX_ZOOM = 16;
	/** A community's shade: alternating, so neighbours are told apart without colour. */
	const SHADES = [0.085, 0.04, 0.125, 0.06];
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import {
		select,
		zoom as zoomBehavior,
		zoomIdentity,
		type ZoomBehavior,
		type ZoomTransform
	} from 'd3';
	import { press, WANDER } from '#lib/floor/press.ts';
	import { reduceMotion } from '#lib/map/format.ts';
	import {
		tieBands,
		tieWay,
		type TieLines,
		type Ties,
		type TieWay
	} from '#lib/map/networkInteractions.ts';
	import {
		allLinks,
		areLinked,
		BADGE_RISE,
		badgesShown,
		badgeWidth,
		clusterAnchors,
		dotGrowth,
		dotScale,
		fitTransform,
		labelBudget,
		labelPlan,
		linkPath,
		nearestLinks,
		nodeAt,
		territories,
		type GraphSample,
		type GraphTransform,
		type GraphView
	} from '#lib/map/networkGraph.ts';

	type Props = {
		sample: GraphSample;
		view: GraphView;
		/** Each account's colour, by position in the view. */
		colors: readonly string[];
		/** Each community's colour, where the map is coloured by community. */
		clusterColors?: readonly string[];
		/**
		 * Each community's community in the file, where the view's are finer
		 * ones found inside those: their ground is cut out of their parent's,
		 * and the parent's edge is drawn over it.
		 */
		parents?: readonly number[];
		/** The accounts kept at full strength; null for all of them. */
		lit: ReadonlySet<number> | null;
		selected: number;
		other: number;
		/** With a pair picked: the accounts linked to both. */
		shared: readonly number[];
		/** With a pair picked that isn't linked: the chain that joins them, ends included. */
		chain: readonly number[] | null;
		/** Whether the map is on a layer about communities only (blocks, or a day's interactions). */
		groupsOnly?: boolean;
		/** There: the arrows between communities, where each community's middle is, its colour, and the one picked. */
		flows?: readonly MapArrow[] | null;
		flowCentres?: readonly { x: number; y: number }[] | null;
		flowColors?: readonly string[];
		pickedGroup?: number | null;
		/** The ties of an interaction layer, when they are what the map draws, and which of them get a line. */
		ties?: Ties | null;
		/** On the live layer: the interactions just heard. */
		marks?: readonly MapMark[] | null;
		/** Whether an account pointed at or picked shows its own links. */
		spokes?: boolean;
		tieLines?: TieLines;
		/** An account pointed at outside the map, in a list beside it. */
		preview: number;
		linksMode: LinksMode;
		showTerritories: boolean;
		showNames: boolean;
		plainWheel: boolean;
		/** The account the map opens on, or -1 to open on the whole of it. Read once. */
		openOn: number;
		label: string;
		tipFor: (pos: number) => MapTip;
		onPick: (pos: number) => void;
		onZoom: (state: ZoomState) => void;
		/** Drawn over the map, inside its box. */
		children?: Snippet;
	};

	let {
		sample,
		view,
		colors,
		clusterColors,
		parents,
		lit,
		selected,
		other,
		shared,
		chain,
		groupsOnly = false,
		flows = null,
		flowCentres = null,
		flowColors,
		pickedGroup = null,
		ties = null,
		marks = null,
		spokes: withSpokes = true,
		tieLines = 'strong',
		preview,
		linksMode,
		showTerritories,
		showNames,
		plainWheel,
		openOn,
		label,
		tipFor,
		onPick,
		onZoom,
		children
	}: Props = $props();

	let size = $state.raw({ w: 0, h: 0 });
	let t = $state.raw<GraphTransform>({ k: 1, x: 0, y: 0 });
	/** How many times the zoom behaviour has been set up: the fitting below waits for it. */
	let zoomReady = $state(0);
	// What the pointer is on, with the view it was on: another view's accounts are other accounts.
	let pointing = $state.raw<{ view: GraphView | null; pos: number }>({ view: null, pos: -1 });

	let svgEl: SVGSVGElement | null = null;
	let zoomer: ZoomBehavior<SVGSVGElement, unknown> | null = null;
	// Whether the window is still where Fit put it: then a resize, or another
	// view, fits again instead of leaving the map off to one side.
	let fitted = true;
	let lastZoom: ZoomState = { atMin: false, atMax: false };
	// The places last fitted: another layer or weight is a new view with the same `x`, and keeps the zoom.
	let fitFor: readonly number[] | null = null;

	const hover = $derived(pointing.view === view ? pointing.pos : -1);
	const setHover = (pos: number) => {
		if (pos !== hover) pointing = { view, pos };
	};

	const measure: Attachment<HTMLDivElement> = (box) => {
		const read = () => {
			const w = Math.round(box.clientWidth);
			const h = Math.round(box.clientHeight);
			const now = untrack(() => size);
			if (w !== now.w || h !== now.h) size = { w, h };
		};
		read();
		const ro = new ResizeObserver(read);
		ro.observe(box);
		return () => ro.disconnect();
	};

	const ready = $derived(size.w > 0 && size.h > 0);
	const fit = $derived(fitTransform(view, Math.max(size.w, 1), Math.max(size.h, 1), 18));

	/** Whether the mouse is pressing or dragging, and how the map stood when it went down (src/lib/floor/press.ts). */
	const pressing = press<{ at: ZoomTransform; fitted: boolean }>();

	const zooming: Attachment<SVGSVGElement> = (svg) => {
		const zoom = zoomBehavior<SVGSVGElement, unknown>()
			.filter((event: Event) => {
				if (event.type === 'wheel') {
					const e = event as WheelEvent;
					return plainWheel || e.ctrlKey || e.metaKey;
				}
				if (event.type.startsWith('touch')) {
					return plainWheel || (event as TouchEvent).touches.length > 1;
				}
				return !(event as MouseEvent).button;
			})
			.clickDistance(WANDER)
			.on('start', (event: { transform: ZoomTransform; sourceEvent: MouseEvent | null }) => {
				pressing.start(event.sourceEvent, { at: event.transform, fitted });
			})
			.on('zoom', (event: { transform: ZoomTransform; sourceEvent: MouseEvent | null }) => {
				const { k, x, y } = event.transform;
				if (event.sourceEvent) {
					pressing.move(event.sourceEvent);
					fitted = false;
				}
				t = { k, x, y };
				const [min, max] = zoom.scaleExtent();
				const next = { atMin: k <= min * 1.001, atMax: k >= max * 0.999 };
				if (next.atMin !== lastZoom.atMin || next.atMax !== lastZoom.atMax) {
					lastZoom = next;
					onZoom(next);
				}
			})
			.on('end', (event: { sourceEvent: MouseEvent | null }) => {
				if (!event.sourceEvent) return;
				// A press that wandered a little moved nothing: the map is put back where it was, and the click picks from there.
				const pressed = pressing.end();
				if (!pressed) return;
				select(svg).call(zoom.transform, pressed.at);
				fitted = pressed.fitted;
			});
		zoomer = zoom;
		svgEl = svg;
		// A double click is two picks, not a zoom.
		select(svg).call(zoom).on('dblclick.zoom', null);
		untrack(() => (zoomReady += 1));
		return () => {
			select(svg).on('.zoom', null);
			zoomer = null;
			svgEl = null;
		};
	};

	const moveTo = (to: ZoomTransform, ms: number) => {
		if (!svgEl || !zoomer) return;
		if (ms && !reduceMotion()) select(svgEl).transition().duration(ms).call(zoomer.transform, to);
		else select(svgEl).call(zoomer.transform, to);
	};

	// Whenever the view or the box changes: the zoom's limits, and where the
	// window sits. A new view starts fitted; a window the visitor has moved
	// is left where they put it.
	$effect(() => {
		const f = fit;
		if (!zoomReady || !ready) return;
		untrack(() => {
			if (!zoomer) return;
			const first = fitFor === null;
			if (fitFor !== view.x) {
				fitFor = view.x;
				fitted = true;
			}
			zoomer
				.extent([
					[0, 0],
					[size.w, size.h]
				])
				.scaleExtent([f.k * MIN_ZOOM, f.k * MAX_ZOOM])
				.translateExtent([
					[-view.width * 0.5, -view.height * 0.5],
					[view.width * 1.5, view.height * 1.5]
				]);
			// Opened by a link to an account: on that account, not on the whole map.
			if (first && openOn >= 0 && openOn < view.ids.length) {
				fitted = false;
				const k = f.k * 2.4;
				moveTo(
					zoomIdentity
						.translate(size.w / 2 - view.x[openOn] * k, size.h / 2 - view.y[openOn] * k)
						.scale(k),
					0
				);
				return;
			}
			if (fitted) moveTo(zoomIdentity.translate(f.x, f.y).scale(f.k), 0);
		});
	});

	export function zoomBy(factor: number) {
		if (!svgEl || !zoomer) return;
		fitted = false;
		if (reduceMotion()) select(svgEl).call(zoomer.scaleBy, factor);
		else select(svgEl).transition().duration(160).call(zoomer.scaleBy, factor);
	}

	export function fitMap() {
		fitted = true;
		moveTo(zoomIdentity.translate(fit.x, fit.y).scale(fit.k), 380);
	}

	/** Bring an account to the middle, zoomed in far enough to read its neighbours' names. */
	export function focusOn(pos: number) {
		if (pos < 0 || pos >= view.ids.length) return;
		fitted = false;
		const k = Math.max(t.k, fit.k * 2.4);
		moveTo(
			zoomIdentity.translate(size.w / 2 - view.x[pos] * k, size.h / 2 - view.y[pos] * k).scale(k),
			520
		);
	}

	// On screen a dot is r·grow wide; in the drawing's own units, which the
	// group below scales by k, that is r·dot.
	const grow = $derived(dotScale(fit.k) * dotGrowth(t.k / fit.k));
	const dot = $derived(grow / t.k);
	const px = $derived(1 / t.k);

	const worldOf = (e: { clientX: number; clientY: number }): [number, number] => {
		const b = svgEl!.getBoundingClientRect();
		return [(e.clientX - b.left - t.x) / t.k, (e.clientY - b.top - t.y) / t.k];
	};
	/** Where the mouse went down, while it is down. */
	let downAt: { x: number; y: number } | null = null;
	const onpointerdown = (e: PointerEvent) => {
		if (e.pointerType === 'mouse') downAt = { x: e.clientX, y: e.clientY };
	};
	const onpointermove = (e: PointerEvent) => {
		if (e.pointerType !== 'mouse' || !svgEl) return;
		if (e.buttons) {
			/*
			 * Dragging the map lets go of the dot pointed at. A press that only
			 * wanders keeps it: letting go would redraw the dots in another
			 * order under the mouse, and the browser would drop the click.
			 */
			if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > WANDER) {
				setHover(-1);
			}
			return;
		}
		downAt = null;
		const [x, y] = worldOf(e);
		setHover(nodeAt(view, x, y, 9 * px, dot));
	};
	const onclick = (e: MouseEvent) => {
		if (!svgEl) return;
		const [x, y] = worldOf(e);
		onPick(nodeAt(view, x, y, 12 * px, dot));
	};
	const onkeydown = (e: KeyboardEvent) => {
		if (!svgEl || !zoomer || e.target !== e.currentTarget) return;
		// With one of these held it is the browser's shortcut, such as Alt+Left for Back.
		if (e.altKey || e.ctrlKey || e.metaKey) return;
		const step = 80 / t.k;
		const pan: Record<string, [number, number]> = {
			ArrowLeft: [step, 0],
			ArrowRight: [-step, 0],
			ArrowUp: [0, step],
			ArrowDown: [0, -step]
		};
		if (pan[e.key]) {
			e.preventDefault();
			fitted = false;
			select(svgEl).call(zoomer.translateBy, ...pan[e.key]);
		} else if (e.key === '+' || e.key === '=') {
			fitted = false;
			select(svgEl).call(zoomer.scaleBy, 1.25);
		} else if (e.key === '-') {
			fitted = false;
			select(svgEl).call(zoomer.scaleBy, 0.8);
		} else if (e.key === '0') {
			fitted = true;
			moveTo(zoomIdentity.translate(fit.x, fit.y).scale(fit.k), 0);
		}
	};

	const ground = $derived(territories(view, parents));
	const edges = $derived.by(() => {
		if (!parents) return null;
		const count = Math.max(-1, ...parents) + 1;
		return territories({
			...view,
			cluster: view.cluster.map((c) => parents[c]),
			clusters: Array.from({ length: count }, () => '')
		});
	});
	const badges = $derived(clusterAnchors(view, !!parents));
	// The file's communities are few enough to badge them all; finer ones take turns with the zoom.
	const badged = $derived(
		parents ? badgesShown(view, badges, t.k) : view.clusters.map((_, c) => c)
	);
	const texture = $derived(
		ties || linksMode === 'none'
			? ''
			: linkPath(view, linksMode === 'all' ? allLinks(view) : nearestLinks(view, 2))
	);
	// On an interaction layer: the ties drawn, faintest band first. Past some
	// thousands of lines (every like is tens of thousands) each is drawn
	// fainter, so the crowd still shows through them (--nx-thin).
	const tiePairs = $derived(ties ? tieBands(ties, tieLines) : []);
	const bands = $derived(tiePairs.map((pairs) => linkPath(view, pairs)));
	const thin = $derived(
		Math.min(
			1,
			6000 /
				Math.max(
					1,
					tiePairs.reduce((sum, b) => sum + b.length, 0)
				)
		) ** 0.8
	);

	// What the pointer adds: nothing picked, the account under it and its
	// links; something picked, only the one account, and its link to the
	// picked one if there is one.
	// A preview from another view's list may name a position this view does not have.
	const pointed = $derived(hover >= 0 ? hover : preview < view.ids.length ? preview : -1);
	const around = $derived(selected < 0 && pointed >= 0 ? pointed : -1);
	const shown = $derived.by(() => {
		if (lit || around < 0 || !withSpokes) return lit;
		// On a layer about communities a dot stands for its community.
		if (groupsOnly) {
			const c = view.cluster[around];
			return new Set(view.ids.flatMap((_, i) => (view.cluster[i] === c ? [i] : [])));
		}
		return new Set([around, ...view.adj[around]]);
	});

	const spokes = $derived.by(() => {
		const hub = selected >= 0 ? selected : around;
		if (hub < 0 || groupsOnly || !withSpokes) return { own: '', both: '' };
		if (other < 0) {
			return {
				own: linkPath(
					view,
					view.adj[hub].map((o) => [hub, o] as const)
				),
				both: ''
			};
		}
		return {
			own: '',
			both: linkPath(view, [
				...shared.map((s) => [hub, s] as const),
				...shared.map((s) => [other, s] as const)
			])
		};
	});
	// On a layer about communities: an arrow for each flow, bowed to its right so the two ways
	// between a pair run apart, from near one community's middle to near the other's, in the
	// colour of the one it leaves and as wide on screen as its strength, with an edge of the
	// background round it so it stands clear of its own community's dots. Worked out at the
	// zoom, so it keeps its size.
	const arrows = $derived.by(() => {
		if (!flows || !flowCentres) return [];
		return flows.map((f) => {
			const a = flowCentres[f.from];
			const b = flowCentres[f.to];
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const len = Math.max(1e-6, Math.hypot(dx, dy));
			const bow = 0.18 * len;
			const cx = (a.x + b.x) / 2 - (dy / len) * bow;
			const cy = (a.y + b.y) / 2 + (dx / len) * bow;
			// Where a point on the curve is, and which way it runs, a share `u` of the way along.
			const at = (u: number) => ({
				x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * cx + u * u * b.x,
				y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * cy + u * u * b.y
			});
			const gap = Math.min(0.3, (16 * px) / len);
			const s = at(gap);
			const e = at(1 - gap);
			const tip = at(1 - gap + 0.01);
			const w = (0.9 + 6.6 * Math.min(1, Math.max(0, f.strength))) * px;
			const ux = tip.x - e.x;
			const uy = tip.y - e.y;
			const ul = Math.max(1e-9, Math.hypot(ux, uy));
			const head = Math.max(6 * px, 2.6 * w);
			const hx = ux / ul;
			const hy = uy / ul;
			const back = { x: e.x - hx * head * 0.3, y: e.y - hy * head * 0.3 };
			const point = { x: e.x + hx * head * 0.7, y: e.y + hy * head * 0.7 };
			const way =
				pickedGroup === null ? undefined : f.from === pickedGroup ? 'out' : ('in' as const);
			return {
				key: `${f.from}:${f.to}`,
				d: `M${s.x},${s.y}Q${cx},${cy} ${back.x},${back.y}`,
				head: `M${point.x},${point.y}L${back.x - hy * head * 0.55},${back.y + hx * head * 0.55}L${back.x + hy * head * 0.55},${back.y - hx * head * 0.55}Z`,
				w,
				edge: w + 2.6 * px,
				color: flowColors?.[f.from],
				way,
				title: f.title
			};
		});
	});
	// On the live layer: each mark an arc from one dot to the other, bowed to its right so two
	// accounts that answer each other draw apart, ending at the edge of the dot it reaches.
	const markArcs = $derived(
		(marks ?? []).flatMap((m) => {
			const ax = view.x[m.from];
			const ay = view.y[m.from];
			const bx = view.x[m.to];
			const by = view.y[m.to];
			if (ax === undefined || bx === undefined) return [];
			const dx = bx - ax;
			const dy = by - ay;
			const len = Math.max(1e-6, Math.hypot(dx, dy));
			const cx = (ax + bx) / 2 - (dy / len) * 0.2 * len;
			const cy = (ay + by) / 2 + (dx / len) * 0.2 * len;
			return [
				{
					key: m.key,
					d: `M${ax},${ay}Q${cx},${cy} ${bx},${by}`,
					x: bx,
					y: by,
					r: view.r[m.to] * dot + 2.5 * px,
					color: m.color,
					strength: m.strength
				}
			];
		})
	);
	// On an interaction layer the hub's ties are sorted by which way they run.
	const tieSpokes = $derived.by(() => {
		const hub = selected >= 0 ? selected : around;
		if (!ties || hub < 0 || other >= 0) return null;
		const by: Record<TieWay, [number, number][]> = { out: [], in: [], both: [] };
		for (const o of view.adj[hub]) {
			const way = tieWay(ties, hub, o);
			if (way) by[way].push([hub, o]);
		}
		return {
			in: linkPath(view, by.in),
			out: linkPath(view, by.out),
			both: linkPath(view, by.both)
		};
	});
	const TIE_WAYS = ['in', 'out', 'both'] as const;

	// Dimmed dots are drawn first, so the ones at full strength sit over them.
	const dotOrder = $derived.by(() => {
		const all = view.ids.map((_, i) => i);
		if (!shown) return all;
		return [...all.filter((i) => !shown.has(i)), ...all.filter((i) => shown.has(i))];
	});

	// Names depend on the zoom alone, not on where the window is, so panning
	// never makes one come and go.
	const zoomStep = $derived(Math.round((t.k / fit.k) * 20) / 20);
	const names = $derived.by(() => {
		// A layer about communities names no account, not even the one pointed at.
		if (!ready || groupsOnly) return [];
		const first = [selected, other, pointed].filter((p) => p >= 0);
		const budget = showNames ? labelBudget(zoomStep * fit.k, fit.k) * (shown ? 2 : 1) : 0;
		return labelPlan(
			sample,
			view,
			zoomStep * fit.k,
			dotScale(fit.k) * dotGrowth(zoomStep),
			budget,
			first,
			shown ?? undefined
		);
	});

	const rings = $derived(
		[
			{ pos: pointed, kind: 'pointed' },
			{ pos: other, kind: 'other' },
			{ pos: selected, kind: 'picked' }
		].filter((ring) => !groupsOnly && ring.pos >= 0 && ring.pos < view.ids.length)
	);
	const joined = (a: number, b: number) =>
		ties ? tieWay(ties, a, b) !== null : areLinked(view, a, b);
	const tieTo = (pos: number) => (ties ? (tieWay(ties, selected, pos) ?? undefined) : undefined);
	const pairLinked = $derived(selected >= 0 && other >= 0 && joined(selected, other));
	const pointedLinked = $derived(
		selected >= 0 && pointed >= 0 && pointed !== selected && joined(selected, pointed)
	);

	const tip = $derived(hover >= 0 ? tipFor(hover) : null);
	const tipX = $derived(hover >= 0 ? view.x[hover] * t.k + t.x : 0);
	const tipY = $derived(hover >= 0 ? view.y[hover] * t.k + t.y : 0);
	const tipBelow = $derived(tipY < 96);
	const tipR = $derived(hover >= 0 ? view.r[hover] * grow + 4 : 0);
</script>

<!-- The box takes the keyboard for panning and zooming; every account is also a button in the panel beside it. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class="nx-canvas"
	data-layer={groupsOnly ? 'groups' : ties ? 'ties' : marks ? 'live' : undefined}
	data-wheel={plainWheel ? 'zoom' : undefined}
	data-hover={hover >= 0 ? '' : undefined}
	tabindex="0"
	role="group"
	aria-label="{label} Arrow keys move the map, plus and minus zoom, zero fits it."
	{onkeydown}
	{@attach measure}
>
	{#if ready}
		<!-- Clicks pick the account under the pointer; the panel's lists are the same picks for a keyboard. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
		<svg
			width={size.w}
			height={size.h}
			class="nx-svg"
			role="img"
			aria-label={label}
			{onpointerdown}
			{onpointermove}
			onpointerleave={() => setHover(-1)}
			{onclick}
			{@attach zooming}
		>
			<!-- --nx-fade thins the ties' lines where the map is drawn small: on a phone they are as many in a ninth of the room. -->
			<g
				transform="translate({t.x},{t.y}) scale({t.k})"
				style:--nx-px="{px}px"
				style:--nx-fade={Math.min(1, t.k)}
				style:--nx-thin={thin}
			>
				{#if showTerritories}
					<g class="nx-ground" aria-hidden="true">
						{#each ground as d, c (c)}
							<path
								{d}
								fill-rule="evenodd"
								class="nx-terr"
								style:fill={clusterColors?.[c]}
								style:stroke={clusterColors?.[c]}
								style:fill-opacity={clusterColors ? 0.13 : SHADES[c % SHADES.length]}
							/>
						{/each}
						{#if edges}
							{#each edges as d, c (c)}
								<path {d} fill-rule="evenodd" class="nx-terr-edge" />
							{/each}
						{/if}
					</g>
				{/if}
				{#if texture}
					<path
						d={texture}
						class="nx-link"
						data-all={linksMode === 'all' ? '' : undefined}
						data-dim={shown ? '' : undefined}
					/>
				{/if}
				{#each bands as d, band (band)}
					{#if d}
						<path {d} class="nx-link" data-band={band} data-dim={shown ? '' : undefined} />
					{/if}
				{/each}
				{#if tieSpokes}
					{#each TIE_WAYS as way (way)}
						{#if tieSpokes[way]}
							<path
								d={tieSpokes[way]}
								class="nx-link-on"
								data-tie={way}
								data-preview={selected < 0 ? '' : undefined}
							/>
						{/if}
					{/each}
				{:else if spokes.own}
					<path d={spokes.own} class="nx-link-on" data-preview={selected < 0 ? '' : undefined} />
				{/if}
				{#if spokes.both}
					<path d={spokes.both} class="nx-link-on" data-shared="" />
				{/if}
				{#if selected >= 0 && other >= 0}
					{#if chain && chain.length > 2 && !pairLinked}
						<path
							d={linkPath(
								view,
								chain.slice(1).map((p, i) => [chain[i], p] as const)
							)}
							class="nx-link-pair"
							data-chain=""
						/>
					{/if}
					{#if pairLinked}
						<path
							d={linkPath(view, [[selected, other]])}
							class="nx-link-pair"
							data-tie={tieTo(other)}
						/>
					{/if}
				{/if}
				{#if pointedLinked && pointed !== other}
					<path
						d={linkPath(view, [[selected, pointed]])}
						class="nx-link-pair"
						data-pointed=""
						data-tie={tieTo(pointed)}
					/>
				{/if}
				<g class="nx-dots">
					{#each dotOrder as i (view.ids[i])}
						<circle
							cx={view.x[i]}
							cy={view.y[i]}
							r={view.r[i] * dot}
							style:fill={colors[i]}
							data-dim={shown && !shown.has(i) ? '' : undefined}
						/>
					{/each}
				</g>
				{#if markArcs.length}
					<g class="nx-marks" aria-hidden="true">
						{#each markArcs as mark (mark.key)}
							<g
								class="nx-mark"
								data-still={mark.strength === undefined ? undefined : ''}
								style:--nx-mark-color={mark.color}
								style:opacity={mark.strength}
							>
								<path d={mark.d} pathLength="1" class="nx-mark-edge" />
								<path d={mark.d} pathLength="1" class="nx-mark-line" />
								<circle cx={mark.x} cy={mark.y} r={mark.r} class="nx-mark-end" />
							</g>
						{/each}
					</g>
				{/if}
				{#if arrows.length}
					<g class="nx-flows">
						{#each arrows as arrow (arrow.key)}
							<g class="nx-flow" data-way={arrow.way} style:--nx-flow-color={arrow.color}>
								<title>{arrow.title}</title>
								<path d={arrow.d} class="nx-flow-edge" stroke-width={arrow.edge} />
								<path d={arrow.head} class="nx-flow-edge-head" />
								<path d={arrow.d} class="nx-flow-line" stroke-width={arrow.w} />
								<path d={arrow.head} class="nx-flow-head" />
							</g>
						{/each}
					</g>
				{/if}
				{#each rings as ring (ring.kind)}
					<circle
						cx={view.x[ring.pos]}
						cy={view.y[ring.pos]}
						r={view.r[ring.pos] * dot + 3.5 * px}
						class="nx-ring"
						data-kind={ring.kind}
					/>
				{/each}
				{#if showTerritories}
					{#each badged as c (c)}
						<!-- Round for a letter, a pill for the longer names of finer communities. -->
						<g
							transform="translate({badges[c].x},{badges[c].y - BADGE_RISE * px}) scale({px})"
							class="nx-badge"
							aria-hidden="true"
						>
							<rect
								x={-badgeWidth(view.clusters[c]) / 2}
								y={-10}
								width={badgeWidth(view.clusters[c])}
								height={20}
								rx={10}
							/>
							<text text-anchor="middle" dy="0.36em">{view.clusters[c]}</text>
						</g>
					{/each}
				{/if}
				<g class="nx-names" aria-hidden="true">
					{#each names as name (name.pos)}
						<text
							x={view.x[name.pos] + (name.left ? -1 : 1) * (view.r[name.pos] * dot + 3.5 * px)}
							y={view.y[name.pos] + 3.6 * px}
							text-anchor={name.left ? 'end' : undefined}
							data-on={name.pos === selected || name.pos === other || name.pos === pointed
								? ''
								: undefined}
						>
							{name.text}
						</text>
					{/each}
				</g>
			</g>
		</svg>
	{/if}
	{#if tip}
		<div
			class="card nx-tip"
			data-below={tipBelow ? '' : undefined}
			style:left="{Math.min(Math.max(tipX, 130), Math.max(130, size.w - 130))}px"
			style:top="{tipBelow ? tipY + tipR : tipY - tipR}px"
			aria-hidden="true"
		>
			<span class="nx-tip-name">{tip.title}</span>
			{#each tip.lines as line (line)}
				<span class="nx-tip-rel">{line}</span>
			{/each}
			{#if tip.hint}
				<span class="nx-tip-hint">{tip.hint}</span>
			{/if}
		</div>
	{/if}
	{@render children?.()}
</div>
