<script lang="ts" module>
	import { layout } from './timeline.ts';

	/** The line is the same on every visit, so it is laid out once. */
	const AT = layout();
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import {
		interpolateZoom,
		select,
		zoom as zoomBehavior,
		zoomIdentity,
		type ZoomBehavior,
		type ZoomTransform
	} from 'd3';
	import { bounds, frame, into, type Insets, type Transform } from '#lib/floor/geometry.ts';
	import { CARRY, pulled, speedOf, type Sample, type Speed } from '#lib/floor/glide.ts';
	import { press, WANDER } from '#lib/floor/press.ts';
	import { keys as shortcuts } from '#lib/keys/keys.svelte.ts';
	import { CELL } from '#lib/rooms.ts';
	import { move, still, TRAVEL } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import {
		dateLabel,
		inkOf,
		KINDS,
		MOMENTS,
		READ_ON,
		rulerSpan,
		sameWho,
		timeOf,
		timeOfX,
		xOfTime,
		YEAR_W,
		type Placed,
		type SectionId
	} from './timeline.ts';

	/**
	 * The About page's timeline, on a canvas of its own behind the essay: the
	 * grid, the line through it, a dot on the line for each day the essay
	 * dates, and a tile for each thing that happened that day.
	 *
	 * The essay leads. `current` is the moment the reader has come to, or the
	 * one they pressed: the canvas comes to rest on it, and it stands forward
	 * of the rest. `reached` is the furthest moment read, and the line is drawn
	 * in ink up to it, filling the dots and tiles it passes. Tiles of other
	 * sections than the one being read stand back. With `overview` the canvas
	 * draws back to the whole line, as it does before the reader has begun.
	 *
	 * The canvas can be dragged, and zoomed with two fingers, a pinch or
	 * Ctrl and the wheel; the wheel alone moves it along the line. Let go, it
	 * carries on a little and stops, as Home's floor does where it shows the
	 * whole of itself. The ruler under it is to scale, and shows which part of
	 * the six years the window is looking at; pressing or dragging along it
	 * goes there.
	 *
	 * Pressing a tile, the arrows beside the ruler, or an arrow key on the
	 * canvas picks a moment (`onpick`): what the page does with that is the
	 * page's. Pointing at a tile draws arcs to the other moments of the same
	 * person, as the Map previews an account's links; the current moment's
	 * are drawn when nothing is pointed at.
	 *
	 * `covered` is what lies over the canvas: the site's tools and the essay.
	 * The canvas fits itself, and centres a moment, in what that and its own
	 * tools leave clear. Where less motion is asked for, it goes from one
	 * place to the next at once, and nothing is drawn in.
	 */
	let {
		current = null,
		reached = -1,
		section = null,
		overview = false,
		covered = { top: 0, bottom: 0 },
		onpick
	}: {
		current?: string | null;
		reached?: number;
		section?: SectionId | null;
		overview?: boolean;
		covered?: Insets;
		onpick: (id: string) => void;
	} = $props();

	/** How far in the canvas goes, and the size a moment is read at. */
	const MAX_K = 2;
	const READ_K = $derived(display.phone ? 0.9 : 1);

	let size = $state({ w: 0, h: 0 });
	let t = $state<Transform>({ k: 1, x: 0, y: 0 });
	/** How tall the canvas's own tools are, which cover it too. */
	let toolsH = $state(0);
	/** The moment being pointed at, whose arcs are drawn. */
	let pointed = $state<string | null>(null);
	/**
	 * What the zoom button asked for, until the reader moves on or the canvas
	 * is moved by hand: the whole line, or a closer look at the moment being
	 * read (the first, before any is).
	 */
	let asked = $state<'whole' | 'close' | null>(null);
	/** Whether the canvas has been laid out, and the line drawn in. */
	let shown = $state(false);

	/** Everything over the canvas: what the page says, and the canvas's own tools. */
	const cover = $derived<Insets>(
		display.phone
			? { ...covered, top: covered.top + toolsH }
			: { ...covered, bottom: covered.bottom + toolsH }
	);
	const clear = $derived({
		left: cover.left ?? 0,
		top: cover.top,
		w: Math.max(1, size.w - (cover.left ?? 0) - (cover.right ?? 0)),
		h: Math.max(1, size.h - cover.top - cover.bottom)
	});
	const ready = $derived(size.w > 0 && size.h > 0);
	const fit = $derived(frame(AT.world, Math.max(size.w, 1), Math.max(size.h, 1), 4, cover));
	const minK = $derived(Math.min(fit.k * 0.9, READ_K));

	const byId = new Map(AT.placed.map((p) => [p.moment.id, p]));
	const now = $derived(current ? (byId.get(current) ?? null) : null);
	/** The sections that have moments: a section without any leaves the whole line as it is. */
	const told = new Set(MOMENTS.map((m) => m.section));
	const dimming = $derived(section !== null && told.has(section));
	/** How far the line is drawn in ink: to the furthest moment read. */
	const drawnTo = $derived(reached >= 0 ? (AT.placed[reached]?.x ?? 0) : 0);

	/** The moment whose arcs are drawn, and the arcs: from it to each other moment of the same person, over the line. */
	const linked = $derived(pointed ? (byId.get(pointed) ?? null) : now);
	const arcs = $derived(
		linked
			? sameWho(MOMENTS, linked.moment).map((other) => {
					const to = byId.get(other.id)!;
					const span = Math.abs(to.x - linked.x);
					const rise = Math.min(span * 0.32, CELL * 6);
					const mid = (to.x + linked.x) / 2;
					return {
						id: other.id,
						d: `M ${linked.x} 0 Q ${mid} ${-rise * 2} ${to.x} 0`
					};
				})
			: []
	);
	const arcInk = $derived(linked ? inkOf(linked.moment.kind) : 'transparent');

	/** Each day's stem reaches the furthest of its tiles on each side, behind the nearer ones. */
	const stems = AT.days.map((day) => {
		const above = day.moments.filter((p) => p.side < 0);
		const below = day.moments.filter((p) => p.side > 0);
		return {
			x: day.x,
			// To the near edge of the furthest tile: between the tiles of a stack it shows, and joins them.
			up: above.length ? -Math.min(...above.map((p) => p.box.y + p.box.h)) : 0,
			down: below.length ? Math.max(...below.map((p) => p.box.y)) : 0,
			kinds: [...new Set(day.moments.map((p) => p.moment.kind))],
			last: Math.max(...day.moments.map((p) => p.index))
		};
	});

	/** The line, in pieces: each stretch from after its year to its cut, and from the cut to the next year. */
	const pieces = (() => {
		const out: { from: number; to: number }[] = [];
		const yearEnd = (x: number) => x + YEAR_W * CELL + 8;
		AT.years.forEach((year, i) => {
			const cut = AT.cuts[i];
			out.push({ from: yearEnd(year.x), to: cut ? cut.from : AT.end });
			const next = AT.years[i + 1];
			if (cut && next) out.push({ from: cut.to, to: next.x - 8 });
		});
		return out;
	})();

	/** How wide the line's own box is: its clip is measured from that box's edges. */
	const LINE_W = AT.end + 8;

	/** Which stretch of the line each moment is in, so the line can come in a stretch at a time. */
	const stretchOf = (x: number) => AT.years.filter((year) => year.x <= x).length - 1;

	/* ─── The ruler ─── */

	const SPAN = rulerSpan();
	const RULER_YEARS = Array.from({ length: SPAN.last - SPAN.first + 1 }, (_, i) => SPAN.first + i);
	let rulerW = $state(0);
	const onRuler = (time: number) => ((time - SPAN.from) / (SPAN.to - SPAN.from)) * rulerW;
	const offRuler = (x: number) => SPAN.from + (x / Math.max(rulerW, 1)) * (SPAN.to - SPAN.from);
	/** Where each year starts on the ruler and where its name goes, and where each moment is. */
	const rulerYears = $derived(
		RULER_YEARS.map((year) => {
			const x = onRuler(Date.UTC(year, 0, 1));
			return { year, x, mid: (x + onRuler(Date.UTC(year + 1, 0, 1))) / 2 };
		})
	);
	const rulerMarks = $derived(
		MOMENTS.map((m) => ({ id: m.id, x: onRuler(timeOf(m.on)), ink: inkOf(m.kind) }))
	);
	/** The stretch of time the window is looking at, as the ruler draws it. */
	const looking = $derived.by(() => {
		if (!ready || !rulerW) return null;
		const from = timeOfX(AT, (clear.left - t.x) / t.k);
		const to = timeOfX(AT, (clear.left + clear.w - t.x) / t.k);
		const a = onRuler(from);
		const b = onRuler(to);
		return { x: a, w: Math.max(3, b - a) };
	});

	/* ─── Moving the canvas ─── */

	let box: HTMLDivElement | undefined;
	let zoom: ZoomBehavior<HTMLDivElement, unknown> | undefined;
	let coasting = 0;

	const put = (to: Transform) => {
		if (box && zoom)
			select(box).call(zoom.transform, zoomIdentity.translate(to.x, to.y).scale(to.k));
	};

	function halt() {
		cancelAnimationFrame(coasting);
		coasting = 0;
		if (box) select(box).interrupt('fly');
	}

	/** Where the canvas may be at a size: never so far that the line leaves what is clear. */
	const kept = (to: Transform): Transform => into(AT.world, to, size.w, size.h, cover);

	/** Where the window rests on a moment: its tile and its dot in the middle of what is clear, at the size it is read at. */
	function viewOf(p: Placed): Transform {
		const k = t.k < READ_K * 0.75 || t.k > MAX_K ? READ_K : t.k;
		const x0 = Math.min(p.box.x, p.x - CELL / 2);
		const x1 = Math.max(p.box.x + p.box.w, p.x + CELL / 2);
		const y0 = Math.min(p.box.y, -CELL / 2);
		const y1 = Math.max(p.box.y + p.box.h, CELL / 2);
		return kept({
			k,
			x: clear.left + clear.w / 2 - ((x0 + x1) / 2) * k,
			y: clear.top + clear.h / 2 - ((y0 + y1) / 2) * k
		});
	}

	/**
	 * Take the canvas somewhere, seen all the way. Far along the line it draws
	 * back as it goes and comes in again as it arrives, the way a map flies, so
	 * the stretch between is passed over and not jumped.
	 */
	function fly(to: Transform) {
		halt();
		if (!box || !zoom) return;
		if (still() || !shown) return put(to);
		const cx = clear.left + clear.w / 2;
		const cy = clear.top + clear.h / 2;
		const path = interpolateZoom(
			[(cx - t.x) / t.k, (cy - t.y) / t.k, clear.w / t.k],
			[(cx - to.x) / to.k, (cy - to.y) / to.k, clear.w / to.k]
		);
		const ms = Math.min(1300, Math.max(TRAVEL, path.duration * 0.55));
		select(box)
			.transition('fly')
			.duration(ms)
			.ease(move)
			.call(zoom.transform, zoomIdentity.translate(to.x, to.y).scale(to.k));
	}

	/** Let go moving, the canvas carries on a little the way it was going, and stops. */
	function coast(speed: Speed) {
		if (still() || Math.hypot(speed.x, speed.y) < 0.12) return;
		const from = { ...t };
		const to = kept({ k: t.k, x: t.x + speed.x * CARRY, y: t.y + speed.y * CARRY });
		const began = performance.now();
		const step = (time: number) => {
			const ms = time - began;
			const x = pulled(from.x, to.x, speed.x, ms);
			const y = pulled(from.y, to.y, speed.y, ms);
			const there = ms > 900 || (Math.abs(x - to.x) < 0.4 && Math.abs(y - to.y) < 0.4);
			put(kept(there ? to : { k: to.k, x, y }));
			coasting = there ? 0 : requestAnimationFrame(step);
		};
		coasting = requestAnimationFrame(step);
	}

	/** Where the canvas should be: what its button asked for, or else what the page says. */
	function settle(animate: boolean) {
		if (!ready) return;
		const close = now ?? AT.placed[0];
		const to =
			asked === 'whole'
				? fit
				: asked === 'close'
					? viewOf(close)
					: overview || !now
						? fit
						: viewOf(now);
		if (animate) fly(to);
		else put(to);
	}

	// The reader moves on, or presses a moment: the canvas follows, a moment later, so a quick scroll is not chased step by step.
	let following: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		void current;
		void overview;
		untrack(() => {
			asked = null;
			clearTimeout(following);
			following = setTimeout(() => settle(true), 90);
		});
		return () => clearTimeout(following);
	});

	// The window changes size, or what covers it does: the canvas is set where it was going, at once.
	$effect(() => {
		void size.w;
		void size.h;
		void cover.top;
		void cover.bottom;
		void cover.left;
		untrack(() => {
			if (!zoom) return;
			zoom.scaleExtent([minK, MAX_K]);
			settle(false);
			if (ready && !shown) requestAnimationFrame(() => (shown = true));
		});
	});

	function viewport(node: HTMLDivElement) {
		box = node;
		const measure = () => (size = { w: node.clientWidth, h: node.clientHeight });
		const watcher = new ResizeObserver(measure);
		watcher.observe(node);
		let samples: Sample[] = [];
		/** Whether the mouse is pressing or dragging, and how the canvas stood when it went down (src/lib/floor/press.ts). */
		const pressing = press<{ at: Transform; asked: typeof asked }>();
		zoom = zoomBehavior<HTMLDivElement, unknown>()
			.filter((event: Event) => !(event as MouseEvent).button && event.type !== 'wheel')
			.scaleExtent([0.1, MAX_K])
			.clickDistance(WANDER)
			.on('start', (event) => {
				if (!event.sourceEvent) return;
				halt();
				samples = [];
				pressing.start(event.sourceEvent, { at: t, asked });
			})
			.on('zoom', (event) => {
				const { k, x, y } = event.transform;
				if (event.sourceEvent) {
					pressing.move(event.sourceEvent);
					asked = null;
					samples.push({ at: performance.now(), x, y, k });
					if (samples.length > 24) samples.shift();
				}
				t = { k, x, y };
			})
			.on('end', (event) => {
				if (!event.sourceEvent) return;
				const pressed = pressing.end();
				if (pressed) {
					// A press that wandered a little moved nothing: the canvas is put back, and goes no further.
					put(pressed.at);
					asked = pressed.asked;
					return;
				}
				coast(speedOf(samples, performance.now()));
			});
		// Kept where the line stays in view, wherever the canvas is moved or sized.
		zoom.constrain((transform: ZoomTransform) => {
			const may = bounds(AT.world, transform.k, size.w, size.h, cover);
			const x = Math.max(may.x[0], Math.min(may.x[1], transform.x));
			const y = Math.max(may.y[0], Math.min(may.y[1], transform.y));
			return x === transform.x && y === transform.y
				? transform
				: zoomIdentity.translate(x, y).scale(transform.k);
		});
		select(node).call(zoom).on('dblclick.zoom', null);
		measure();

		/*
		 * The wheel moves the canvas along the line, whichever way it is turned,
		 * since there is only one way to go. With Ctrl, which is also what a
		 * trackpad's pinch sends, it zooms round the pointer.
		 */
		const turn = (event: WheelEvent) => {
			if (!zoom) return;
			event.preventDefault();
			halt();
			asked = null;
			const unit = event.deltaMode === 1 ? 16 : event.deltaMode ? size.h : 1;
			if (event.ctrlKey || event.metaKey) {
				const edge = node.getBoundingClientRect();
				const by = 2 ** (-event.deltaY * unit * 0.01);
				select(node).call(zoom.scaleBy, by, [event.clientX - edge.left, event.clientY - edge.top]);
				return;
			}
			const along = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
			select(node).call(zoom.translateBy, (-along * unit) / t.k, 0);
		};
		node.addEventListener('wheel', turn, { passive: false });

		/*
		 * The canvas is moved by its transform, never by scrolling. A browser
		 * scrolls it all the same to show a tile that takes the focus off the
		 * edge of the window: that is taken back, and the canvas goes to it.
		 */
		const unscroll = () => {
			if (!node.scrollLeft && !node.scrollTop) return;
			node.scrollLeft = node.scrollTop = 0;
		};
		node.addEventListener('scroll', unscroll);

		return () => {
			halt();
			watcher.disconnect();
			node.removeEventListener('wheel', turn);
			node.removeEventListener('scroll', unscroll);
			box = undefined;
			zoom = undefined;
		};
	}

	/** A tile that takes the focus and is not in view is brought into it. */
	function onfocusin(event: FocusEvent) {
		const id = (event.target as HTMLElement).closest<HTMLElement>('[data-moment]')?.dataset.moment;
		const p = id ? byId.get(id) : undefined;
		if (!p) return;
		const left = p.box.x * t.k + t.x;
		const right = (p.box.x + p.box.w) * t.k + t.x;
		if (left < clear.left || right > clear.left + clear.w) fly(viewOf(p));
	}

	/** The moment before or after the current one; with none, the first or the last. */
	function neighbour(by: number): string | undefined {
		const at = now ? now.index : by > 0 ? -1 : MOMENTS.length;
		return MOMENTS[Math.max(0, Math.min(MOMENTS.length - 1, at + by))]?.id;
	}

	function step(by: number) {
		const id = neighbour(by);
		if (id) onpick(id);
	}

	// The timeline's keys are its own on the About page: the site's shortcuts leave them alone (src/lib/keys).
	$effect(() => shortcuts.claim('about'));

	function onkeydown(event: KeyboardEvent) {
		const onTile = event.target !== event.currentTarget;
		/** Pick a moment; from a tile, the focus goes with it to the moment's own tile. */
		const go = (id: string | undefined) => {
			if (!id) return;
			onpick(id);
			if (onTile)
				box?.querySelector<HTMLElement>(`[data-moment="${id}"]`)?.focus({ preventScroll: true });
		};
		const keys: Record<string, () => void> = {
			ArrowRight: () => go(neighbour(1)),
			ArrowLeft: () => go(neighbour(-1)),
			Home: () => go(MOMENTS[0].id),
			End: () => go(MOMENTS[MOMENTS.length - 1].id),
			'0': () => toggleWhole(),
			'+': () => zoomBy(1.4),
			'=': () => zoomBy(1.4),
			'-': () => zoomBy(1 / 1.4)
		};
		const act = keys[event.key];
		if (!act) return;
		event.preventDefault();
		act();
	}

	function zoomBy(by: number) {
		if (!box || !zoom) return;
		halt();
		const point: [number, number] = [clear.left + clear.w / 2, clear.top + clear.h / 2];
		const sel = select(box);
		if (still()) sel.call(zoom.scaleBy, by, point);
		else sel.transition('fly').duration(TRAVEL).ease(move).call(zoom.scaleBy, by, point);
	}

	function toggleWhole() {
		asked = nearFit ? 'close' : 'whole';
		settle(true);
	}

	/** Whether the window is drawn back to about the whole line already. */
	const nearFit = $derived(t.k <= fit.k * 1.15);

	/** Pressing or dragging along the ruler takes the canvas to that time, at the size it is. */
	function ruler(node: HTMLElement) {
		let held = false;
		const go = (event: PointerEvent, animate: boolean) => {
			const edge = node.getBoundingClientRect();
			const time = offRuler(Math.max(0, Math.min(rulerW, event.clientX - edge.left)));
			const x = xOfTime(AT, time);
			const k = Math.max(t.k, Math.min(READ_K, fit.k * 2.5));
			const to = kept({ k, x: clear.left + clear.w / 2 - x * k, y: t.y });
			asked = null;
			if (animate) fly(to);
			else {
				halt();
				put(to);
			}
		};
		const down = (event: PointerEvent) => {
			held = true;
			node.setPointerCapture(event.pointerId);
			go(event, true);
		};
		const drag = (event: PointerEvent) => held && go(event, false);
		const up = () => (held = false);
		node.addEventListener('pointerdown', down);
		node.addEventListener('pointermove', drag);
		node.addEventListener('pointerup', up);
		node.addEventListener('pointercancel', up);
		const watcher = new ResizeObserver(() => (rulerW = node.clientWidth));
		watcher.observe(node);
		return () => {
			watcher.disconnect();
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', drag);
			node.removeEventListener('pointerup', up);
			node.removeEventListener('pointercancel', up);
		};
	}

	function tools(node: HTMLElement) {
		const watcher = new ResizeObserver(() => (toolsH = node.offsetHeight + 12));
		watcher.observe(node);
		return () => watcher.disconnect();
	}

	const fine = $derived(Math.max(0, Math.min(1, (CELL * t.k - 9) / 9)));
	/** Drawn back too far to read a tile: the tiles are blocks of their ink, and the line keeps its weight. */
	const far = $derived(t.k < 0.42);
	const readOn = dateLabel({ on: READ_ON, precision: 'day' });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	class="canvas"
	data-shown={shown || undefined}
	data-far={far || undefined}
	role="group"
	aria-label="Timeline of everything the essay dates. Arrow keys go from one moment to the next, zero shows the whole line, plus and minus zoom."
	tabindex="0"
	style:--gs="{CELL * t.k}px"
	style:--gx="{t.x}px"
	style:--gy="{t.y}px"
	style:--fine={fine}
	{onkeydown}
	{onfocusin}
	{@attach viewport}
>
	<div class="world" style:transform="translate({t.x}px, {t.y}px) scale({t.k})" style:--k={t.k}>
		<svg class="arcs" width="1" height="1" aria-hidden="true">
			{#each arcs as arc (`${linked?.moment.id}-${arc.id}`)}
				<path d={arc.d} pathLength="1" style:stroke={arcInk} />
			{/each}
		</svg>

		{#each AT.years as year, i (year.year)}
			<span
				class="year display"
				style:left="{year.x}px"
				style:width="{YEAR_W * CELL}px"
				style:--stretch={i}
				aria-hidden="true"
			>
				{year.year}
			</span>
		{/each}

		<div class="line" style:width="{LINE_W}px" aria-hidden="true">
			{#each pieces as piece, i (i)}
				<i class="piece" style:left="{piece.from}px" style:width="{piece.to - piece.from}px"></i>
			{/each}
		</div>
		<div
			class="line drawn"
			aria-hidden="true"
			style:width="{LINE_W}px"
			style:clip-path="inset(-6px {Math.max(0, LINE_W - drawnTo)}px -6px -6px)"
		>
			{#each pieces as piece, i (i)}
				<i class="piece" style:left="{piece.from}px" style:width="{piece.to - piece.from}px"></i>
			{/each}
		</div>
		{#each AT.cuts as cut, i (i)}
			<i
				class="cut"
				style:left="{cut.from}px"
				style:width="{cut.to - cut.from}px"
				aria-hidden="true"
			></i>
		{/each}

		{#each stems as stem (stem.x)}
			{#if stem.up}
				<i
					class="stem"
					style:left="{stem.x}px"
					style:top="{-stem.up}px"
					style:height="{stem.up}px"
					aria-hidden="true"
				></i>
			{/if}
			{#if stem.down}
				<i
					class="stem"
					style:left="{stem.x}px"
					style:top="0px"
					style:height="{stem.down}px"
					aria-hidden="true"
				></i>
			{/if}
			<i
				class="dot"
				data-reached={stem.last <= reached || undefined}
				data-now={now?.x === stem.x || undefined}
				style:left="{stem.x}px"
				style:--stretch={stretchOf(stem.x)}
				style:--fill={stem.kinds.length === 1
					? inkOf(stem.kinds[0])
					: `conic-gradient(${stem.kinds
							.map(
								(kind, i, all) =>
									`${inkOf(kind)} ${(i / all.length) * 100}% ${((i + 1) / all.length) * 100}%`
							)
							.join(', ')})`}
				style:--ring={inkOf(stem.kinds[0])}
				aria-hidden="true"
			></i>
		{/each}

		<ol class="moments">
			{#each AT.placed as p (p.moment.id)}
				<li>
					<button
						class="moment"
						type="button"
						data-moment={p.moment.id}
						data-side={p.side < 0 ? 'above' : 'below'}
						data-read={p.index <= reached || undefined}
						data-current={p.moment.id === current || undefined}
						data-dim={(dimming && p.moment.section !== section && p.moment.id !== current) ||
							undefined}
						aria-current={p.moment.id === current ? 'step' : undefined}
						style:left="{p.box.x}px"
						style:top="{p.box.y}px"
						style:width="{p.box.w}px"
						style:height="{p.box.h}px"
						style:--ink={inkOf(p.moment.kind)}
						style:--stretch={stretchOf(p.x)}
						onclick={() => onpick(p.moment.id)}
						onpointerenter={() => (pointed = p.moment.id)}
						onpointerleave={() => {
							if (pointed === p.moment.id) pointed = null;
						}}
					>
						<time class="date mono" datetime={p.moment.on}>{dateLabel(p.moment)}</time>
						<span class="title">{p.moment.title}</span>
						{#if p.moment.line}<span class="sub">{p.moment.line}</span>{/if}
					</button>
				</li>
			{/each}
		</ol>

		<div class="end" style:left="{AT.end}px" aria-hidden="true">
			<i></i>
			<span class="mono">Sources read {readOn}</span>
		</div>
	</div>
</div>

<div
	class="tools"
	data-phone={display.phone || undefined}
	style:--clear-left="{covered.left ?? 0}px"
	{@attach tools}
>
	<div class="row">
		<ul class="key" aria-label="Key">
			{#each KINDS as kind (kind.kind)}
				<li><i style:--ink={kind.ink} aria-hidden="true"></i>{kind.name}</li>
			{/each}
		</ul>
		<div class="buttons">
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-label="Earlier"
				onclick={() => step(-1)}
			>
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-label="Later"
				onclick={() => step(1)}
			>
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
			<button class="btn" data-size="small" type="button" onclick={toggleWhole}>
				{nearFit ? 'Zoom in' : 'Fit all'}
			</button>
		</div>
	</div>
	<div class="ruler" aria-hidden="true" {@attach ruler}>
		{#if rulerW}
			<svg width={rulerW} height="30">
				{#each rulerYears as year (year.year)}
					<line class="tick" x1={year.x} x2={year.x} y1="9" y2="21" />
					<text x={year.mid} y="29">{year.year}</text>
				{/each}
				<line class="base" x1="0" x2={rulerW} y1="15" y2="15" />
				{#each rulerMarks as mark, i (mark.id)}
					<line
						class="mark"
						data-reached={i <= reached || undefined}
						x1={mark.x}
						x2={mark.x}
						y1="8"
						y2="15"
						style:stroke={mark.ink}
					/>
				{/each}
				{#if looking}
					<rect class="window" x={looking.x} y="3.5" width={looking.w} height="15" rx="2" />
				{/if}
			</svg>
		{/if}
	</div>
</div>

<style>
	.canvas {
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

	.canvas:active {
		cursor: grabbing;
	}

	.canvas:focus {
		outline: none;
	}

	.canvas:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: -2px;
	}

	.world {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
		/* Nothing in it is wider than the line: the tiles and the lines are placed from its corner. */
		width: 0;
		height: 0;
	}

	/* ─── The line ─── */

	.line {
		position: absolute;
		top: 0;
		left: 0;
		transition: clip-path var(--motion-travel) var(--ease-move);
	}

	/* The line, the stems and the dots keep a weight on the screen however far the canvas is drawn back. */
	.piece {
		--thick: max(2px, calc(1.4px / var(--k)));
		position: absolute;
		top: calc(var(--thick) / -2);
		height: var(--thick);
		background: var(--border-medium);
	}

	/* Drawn in ink as far as the reader has read. */
	.drawn .piece {
		background: var(--text-primary);
	}

	/* A stretch cut out of the line: hatched, between two short bars. */
	.cut {
		position: absolute;
		top: -10px;
		height: 20px;
		background: repeating-linear-gradient(
			-60deg,
			var(--border-strong) 0 1.5px,
			transparent 1.5px 6px
		);
		border-inline: 2px solid var(--border-strong);
	}

	/* The year a stretch comes back in, written large where it starts. */
	.year {
		position: absolute;
		top: 0;
		translate: 0 -50%;
		font-size: calc(var(--cell) * 1.3);
		line-height: 1;
		text-align: center;
		color: color-mix(in srgb, var(--text-primary) 26%, transparent);
		pointer-events: none;
		user-select: none;
	}

	.stem {
		--thick: max(1.5px, calc(1px / var(--k)));
		position: absolute;
		width: var(--thick);
		margin-left: calc(var(--thick) / -2);
		background: var(--border-strong);
	}

	/* A day: hollow until the reader gets there, then filled with its moments' inks. */
	.dot {
		--d: max(14px, calc(7px / var(--k)));
		position: absolute;
		top: 0;
		width: var(--d);
		height: var(--d);
		margin: calc(var(--d) / -2) 0 0 calc(var(--d) / -2);
		background: var(--bg-elevated);
		border: 2px solid var(--ring);
		border-radius: 50%;
		transition:
			background var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-panel) var(--ease-soft),
			scale var(--motion-panel) var(--ease-soft);
	}

	.dot[data-reached] {
		background: var(--fill);
		border-color: var(--bg-elevated);
		box-shadow: 0 0 0 1px var(--ring);
	}

	.dot[data-now] {
		scale: 1.35;
		box-shadow:
			0 0 0 1px var(--ring),
			0 0 0 5px color-mix(in srgb, var(--ring) 22%, transparent);
	}

	/* The other moments of the same person, arced to over the line and drawn in from the one they leave. */
	.arcs {
		position: absolute;
		top: 0;
		left: 0;
		overflow: visible;
		pointer-events: none;
	}

	.arcs path {
		fill: none;
		stroke-width: 1.5px;
		stroke-dasharray: 1;
		stroke-dashoffset: 0;
		opacity: 0.75;
		animation: arc-in var(--motion-travel) var(--ease-move) both;
	}

	@keyframes arc-in {
		from {
			stroke-dashoffset: 1;
		}
	}

	/* ─── The tiles ─── */

	.moments {
		display: contents;
	}

	.moment {
		position: absolute;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 9px 12px 10px;
		overflow: hidden;
		font: inherit;
		text-align: left;
		color: var(--text-primary);
		background: color-mix(in srgb, var(--ink) calc(var(--tile-mix) * 0.45), var(--bg-elevated));
		border: 1.5px solid color-mix(in srgb, var(--ink) 34%, var(--tile-edge-base));
		border-radius: var(--radius-card);
		cursor: pointer;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-panel) var(--ease-soft),
			opacity var(--motion-panel) var(--ease-soft);
	}

	/* Read: coloured in, in its ink, as a room's tile is. */
	.moment[data-read] {
		background: color-mix(in srgb, var(--ink) var(--tile-mix), var(--bg-elevated));
		border-color: color-mix(in srgb, var(--ink) var(--tile-edge-mix), var(--tile-edge-base));
	}

	@media (hover: hover) {
		.moment:hover {
			background: color-mix(in srgb, var(--ink) calc(var(--tile-mix) + 6%), var(--bg-elevated));
		}
	}

	/* The one being read stands forward: its edge in its own ink, and a shadow under it. */
	.moment[data-current] {
		border-color: var(--ink);
		box-shadow: var(--shadow-pop);
	}

	/*
	 * Another section's, while one with moments of its own is read. Its words
	 * stand back and its paper stays whole, so nothing behind it shows through.
	 */
	.moment[data-dim] {
		background: var(--bg-elevated);
		border-color: color-mix(in srgb, var(--ink) 18%, var(--tile-edge-base));
	}

	.moment > * {
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	.moment[data-dim] > * {
		opacity: 0.42;
	}

	/* Too far to read: a block of its ink, read or not. */
	.canvas[data-far] .moment {
		background: color-mix(in srgb, var(--ink) 30%, var(--bg-elevated));
		border-color: color-mix(in srgb, var(--ink) 70%, var(--tile-edge-base));
	}

	.canvas[data-far] .moment[data-dim] {
		background: color-mix(in srgb, var(--ink) 12%, var(--bg-elevated));
		border-color: color-mix(in srgb, var(--ink) 30%, var(--tile-edge-base));
	}

	.canvas[data-far] .moment > *,
	.canvas[data-far] .end {
		opacity: 0;
	}

	.date {
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 500;
		letter-spacing: 0.04em;
		color: var(--text-tertiary);
		text-transform: uppercase;
	}

	.title {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.95rem;
		font-weight: 650;
		line-height: 1.25;
		color: color-mix(in srgb, var(--ink) var(--name-mix), var(--text-primary));
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.sub {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--text-secondary);
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	/* Where the line ends: the day the page's sources were read. */
	.end {
		position: absolute;
		top: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		translate: 0 -50%;
		white-space: nowrap;
	}

	.end i {
		width: 2px;
		height: 22px;
		background: var(--text-tertiary);
	}

	.end span {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	/* ─── Coming in ─── */

	/*
	 * The first time the canvas is shown the line is drawn along from its
	 * start, and each stretch's dots, tiles and year come up after it, a
	 * stretch at a time.
	 */
	.canvas:not([data-shown]) .world {
		visibility: hidden;
	}

	.canvas[data-shown] .line:not(.drawn) {
		animation: line-in 900ms var(--ease-move) both;
	}

	.canvas[data-shown] :is(.moment, .dot, .year) {
		animation: set-down var(--motion-panel) var(--ease-soft) both;
		animation-delay: calc(160ms + var(--stretch, 0) * 130ms);
	}

	@keyframes line-in {
		from {
			clip-path: inset(-6px 100% -6px -6px);
		}

		to {
			clip-path: inset(-6px -100vw -6px -6px);
		}
	}

	@keyframes set-down {
		from {
			opacity: 0;
		}
	}

	/* ─── The canvas's own tools: the key, the arrows, and the ruler ─── */

	.tools {
		position: absolute;
		right: var(--tool-edge);
		bottom: var(--tool-edge);
		z-index: 1;
		display: grid;
		gap: 6px;
		width: min(520px, calc(100% - var(--clear-left) - 2 * var(--tool-edge)));
		padding: 8px 12px 6px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-tool);
	}

	.tools[data-phone] {
		top: calc(var(--inset-top) + var(--dock-gap));
		right: var(--dock-gap);
		bottom: auto;
		left: var(--dock-gap);
		width: auto;
		padding: 6px 10px 4px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-secondary);
	}

	.key li {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.key i {
		width: 10px;
		height: 10px;
		background: var(--ink);
		border-radius: 50%;
	}

	.buttons {
		display: flex;
		gap: 4px;
	}

	.buttons .btn {
		min-width: 32px;
		min-height: 30px;
		padding: 0 8px;
	}

	.ruler {
		height: 30px;
		cursor: pointer;
		touch-action: none;
	}

	.ruler svg {
		display: block;
		overflow: visible;
	}

	.ruler text {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: 8.5px;
		fill: var(--text-tertiary);
		text-anchor: middle;
	}

	.ruler .base {
		stroke: var(--border-strong);
		stroke-width: 1;
	}

	.ruler .tick {
		stroke: var(--border-medium);
		stroke-width: 1;
	}

	.ruler .mark {
		stroke-width: 1.5;
		opacity: 0.5;
	}

	.ruler .mark[data-reached] {
		opacity: 1;
	}

	.ruler .window {
		fill: color-mix(in srgb, var(--text-accent) 12%, transparent);
		stroke: var(--text-primary);
		stroke-width: 1.25;
	}

	@media (prefers-reduced-motion: reduce) {
		.line,
		.dot,
		.moment {
			transition: none;
		}
	}
</style>
