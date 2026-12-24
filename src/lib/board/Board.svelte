<script lang="ts">
	import { flushSync, onMount, untrack } from 'svelte';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { NOTE_TEXT, store } from '#lib/data/store.svelte.ts';
	import type { Ink, Note, NoteColor } from '#lib/data/types.ts';
	import { unsent, type NoteDraft } from '#lib/forum/unsent.svelte.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { CELL } from '#lib/rooms.ts';
	import { theme } from '#lib/theme.svelte.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { Batch } from './batch.svelte.ts';
	import {
		BOARD,
		clampView,
		contentBox,
		drawingAt,
		frameBox,
		INKS,
		keepLine,
		MAX_ZOOM,
		minZoom,
		NOTE,
		NOTE_COLORS,
		noteFont,
		openingView,
		placeNote,
		toBoard,
		WIDTHS,
		zoomAround,
		type Box,
		type Pt,
		type Tool,
		type View
	} from './board.ts';
	import Icon from './Icon.svelte';
	import { clipToBoard, paintLive, paintStep, paintStrokes, type Colors } from './ink.ts';

	/**
	 * The whiteboard: one board for the whole group, which every member
	 * draws on and sticks notes to. Each stroke and note is a record in its
	 * writer's own repo in the group's rooms space, and the board is all of
	 * them laid down together (src/lib/atproto/records.ts).
	 *
	 * Two canvases, the board and its ink (src/lib/board/ink.ts), under a
	 * layer of notes that moves with them. An eraser takes away the ink under
	 * it, whoever drew it, but a note is its writer's: only they can move it,
	 * change it or take it down.
	 *
	 * One finger or the mouse draws, erases or puts a note up, depending on
	 * the tool; two fingers move and zoom. Scrolling moves the board, and
	 * pinching or Ctrl and scrolling zooms it, as in other drawing tools.
	 *
	 * With the Move tool, a press on what someone else put up says whose it is
	 * and has the "…" to report it (src/lib/moderation/ModMenu.svelte).
	 */

	type Mode = 'move' | Tool | 'note';

	const MODES: { id: Mode; name: string; key: string }[] = [
		{ id: 'move', name: 'Move', key: 'H' },
		{ id: 'marker', name: 'Marker', key: 'M' },
		{ id: 'eraser', name: 'Eraser', key: 'E' },
		{ id: 'note', name: 'Note', key: 'S' }
	];
	const KEYS: Record<string, Mode> = {
		h: 'move',
		v: 'move',
		m: 'marker',
		p: 'marker',
		e: 'eraser'
	};
	const SIZES: Record<Tool, readonly string[]> = {
		marker: ['Fine', 'Medium', 'Bold'],
		eraser: ['Small', 'Medium', 'Large']
	};
	const inkName = (ink: Ink) => (ink === 'ink' ? 'Ink' : `Colour ${ink.slice(-1)}`);
	const cssInk = (ink: Ink) => (ink === 'ink' ? 'var(--text-primary)' : `var(--${ink})`);

	let mode = $state<Mode>('marker');
	let ink = $state<Ink>('ink');
	let widths = $state<Record<Tool, number>>({
		marker: WIDTHS.marker.offered[1],
		eraser: WIDTHS.eraser.offered[1]
	});
	let noteColor = $state<NoteColor>('data-2');

	const batch = new Batch();
	const drawings = $derived(store.db.drawings);
	const notes = $derived(store.db.notes);
	const me = $derived(store.me);
	const mine = (note: Note) => !!me && note.by.id === me.id;
	const canUndo = $derived(
		batch.strokes.length > 0 || (!!me && drawings.some((d) => d.by.id === me.id))
	);
	const empty = $derived(!drawings.length && !notes.length && !batch.strokes.length);
	const strokeCount = $derived(drawings.reduce((n, d) => n + d.strokes.length, 0));

	/* ── The window over the board ── */

	let port = $state<HTMLDivElement>();
	let back = $state<HTMLCanvasElement>();
	let front = $state<HTMLCanvasElement>();
	let size = $state({ w: 0, h: 0 });
	let view = $state.raw<View>({ x: 0, y: 0, k: 1 });
	let opened = false;

	const dpr = () =>
		typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;

	$effect(() => {
		const el = port;
		if (!el) return;
		const observer = new ResizeObserver(() => {
			const w = el.clientWidth;
			const h = el.clientHeight;
			if (!w || !h) return;
			size = { w, h };
			const ratio = dpr();
			for (const canvas of [back, front]) {
				if (!canvas) continue;
				canvas.width = Math.round(w * ratio);
				canvas.height = Math.round(h * ratio);
			}
			if (!opened) {
				opened = true;
				view = openingView(store.db.drawings, store.db.notes, w, h);
			} else {
				view = clampView(view, w, h);
			}
			// A canvas is cleared when it is resized: draw it again before the next frame shows.
			paintNow();
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	/** Moving the view smoothly, for the zoom buttons and to bring a note being written into reach. */
	let tween = 0;
	function animateTo(target: View, ms = 260) {
		cancelAnimationFrame(tween);
		const from = view;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			view = target;
			return;
		}
		const start = performance.now();
		const step = (now: number) => {
			const t = Math.min(1, (now - start) / ms);
			const e = 1 - (1 - t) ** 3;
			view = {
				k: from.k + (target.k - from.k) * e,
				x: from.x + (target.x - from.x) * e,
				y: from.y + (target.y - from.y) * e
			};
			if (t < 1) tween = requestAnimationFrame(step);
		};
		tween = requestAnimationFrame(step);
	}

	const zoomBy = (factor: number) =>
		animateTo(zoomAround(view, factor, size.w / 2, size.h / 2, size.w, size.h));

	/** Show everything on the board, or the whole board when it is empty. */
	function fit() {
		const box = contentBox(drawings, notes) ?? { x: 0, y: 0, w: BOARD.w, h: BOARD.h };
		animateTo(frameBox(box, size.w, size.h, CELL, 1));
	}

	/* ── Painting ── */

	let colors: Colors = {
		ink: '#000',
		'data-1': '#000',
		'data-2': '#000',
		'data-3': '#000',
		'data-4': '#000'
	};
	let paper = { fill: '#fff', line: 'rgba(0,0,0,0.1)', edge: 'rgba(0,0,0,0.2)' };
	let stale = true;

	// The palette or the shade changed: the inks are other colours now.
	$effect(() => {
		void theme.shade;
		void theme.palette;
		stale = true;
		requestPaint();
	});

	function readColors() {
		if (!port) return;
		const css = getComputedStyle(port);
		const get = (name: string) => css.getPropertyValue(name).trim();
		colors = Object.fromEntries(
			INKS.map((i) => [i, get(i === 'ink' ? '--text-primary' : `--${i}`)])
		) as Colors;
		paper = { fill: get('--bg-elevated'), line: get('--grid-line'), edge: get('--border-medium') };
		stale = false;
	}

	let frame = 0;
	function requestPaint() {
		if (!frame && typeof requestAnimationFrame === 'function')
			frame = requestAnimationFrame(paintNow);
	}

	function paintNow() {
		cancelAnimationFrame(frame);
		frame = 0;
		if (!back || !front || !size.w) return;
		if (stale) readColors();
		paintBoard(back);
		paintInk(front);
	}

	$effect(() => {
		void view;
		void drawings;
		void batch.strokes;
		requestPaint();
	});

	/** What of the board is in the window, in board units. */
	const seen = (): Box => ({
		x: -view.x / view.k,
		y: -view.y / view.k,
		w: size.w / view.k,
		h: size.h / view.k
	});

	/** The board itself: its paper, and the grid on it, a line a cell as on the rest of the site. */
	function paintBoard(canvas: HTMLCanvasElement) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const ratio = dpr();
		const { x, y, k } = view;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const left = Math.round(x * ratio);
		const top = Math.round(y * ratio);
		const right = Math.round((x + BOARD.w * k) * ratio);
		const bottom = Math.round((y + BOARD.h * k) * ratio);
		ctx.fillStyle = paper.fill;
		ctx.fillRect(left, top, right - left, bottom - top);

		// Zoomed far out, a line every five cells, then every twenty-five, so the grid never turns to fog.
		let step = CELL;
		while (step * k < 12) step *= 5;
		const line = Math.max(1, Math.round(ratio));
		ctx.fillStyle = paper.line;
		const view0 = seen();
		for (let bx = Math.max(step, Math.ceil(view0.x / step) * step); bx < BOARD.w; bx += step) {
			const sx = Math.round((x + bx * k) * ratio);
			if (sx > canvas.width) break;
			ctx.fillRect(sx, top, line, bottom - top);
		}
		for (let by = Math.max(step, Math.ceil(view0.y / step) * step); by < BOARD.h; by += step) {
			const sy = Math.round((y + by * k) * ratio);
			if (sy > canvas.height) break;
			ctx.fillRect(left, sy, right - left, line);
		}
		ctx.strokeStyle = paper.edge;
		ctx.lineWidth = line;
		ctx.strokeRect(left + line / 2, top + line / 2, right - left - line, bottom - top - line);
	}

	function toView(ctx: CanvasRenderingContext2D) {
		const ratio = dpr();
		ctx.setTransform(ratio * view.k, 0, 0, ratio * view.k, ratio * view.x, ratio * view.y);
	}

	/** The ink: every stroke kept, then those waiting to be written, then the one being drawn. */
	function paintInk(canvas: HTMLCanvasElement) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.save();
		toView(ctx);
		clipToBoard(ctx);
		const box = seen();
		for (const drawing of drawings) paintStrokes(ctx, drawing.strokes, colors, box);
		paintStrokes(ctx, batch.strokes, colors, box);
		if (gesture?.kind === 'draw') paintLive(ctx, gesture, gesture.points, colors);
		ctx.restore();
	}

	/* ── Pointers ── */

	type Gesture =
		| { kind: 'draw'; id: number; tool: Tool; color: Ink; width: number; points: Pt[] }
		| { kind: 'pan'; id: number; from: Pt; start: View }
		| { kind: 'pinch'; a: number; b: number; mid: Pt; span: number; start: View }
		/** Down in move or note mode: a tap, or the start of a pan or of moving a note, if it is on one of theirs. */
		| { kind: 'press'; id: number; at: Pt; note: Note | null; other: Note | null }
		| { kind: 'drag'; id: number; note: Note; grab: Pt }
		/** Fingers still down after a pinch: nothing happens until they are all up. */
		| { kind: 'done' };

	let gesture: Gesture | null = null;
	const pointers = new Map<number, Pt>();
	const pens = new Set<number>();
	/** Where the note being moved is now, until it is let go. */
	let dragAt = $state<{ id: string; x: number; y: number } | null>(null);
	let panning = $state(false);
	let space = $state(false);
	/** Where the eraser's outline is drawn, following a mouse or a pen. */
	let ring = $state<Pt | null>(null);

	const local = (
		e: { clientX: number; clientY: number },
		rect = port!.getBoundingClientRect()
	) => ({
		x: e.clientX - rect.left,
		y: e.clientY - rect.top
	});

	function down(e: PointerEvent) {
		if (!port || (e.button !== 0 && e.button !== 1)) return;
		// A hand resting on a tablet while a pen draws is not a second finger.
		if (e.pointerType === 'touch' && pens.size) return;
		cancelAnimationFrame(tween);
		if (editing) {
			finishEditing();
			return;
		}
		const at = local(e);
		pointers.set(e.pointerId, at);
		if (e.pointerType === 'pen') pens.add(e.pointerId);
		port.setPointerCapture(e.pointerId);

		if (pointers.size === 2) return startPinch();
		if (pointers.size > 2 || gesture) return;
		batch.wait();

		if (e.button === 1 || space) {
			gesture = { kind: 'pan', id: e.pointerId, from: at, start: view };
			panning = true;
		} else if (mode === 'marker' || mode === 'eraser') {
			const p = toBoard(view, at.x, at.y);
			gesture = {
				kind: 'draw',
				id: e.pointerId,
				tool: mode,
				color: ink,
				width: widths[mode],
				points: [p]
			};
			step(gesture, null, p);
		} else {
			const el = (e.target as Element).closest<HTMLElement>('[data-note]');
			const note = el ? notes.find((n) => n.id === el.dataset.note) : undefined;
			const own = !!note && mine(note);
			gesture = {
				kind: 'press',
				id: e.pointerId,
				at,
				note: own ? note : null,
				other: note && !own ? note : null
			};
		}
	}

	function startPinch() {
		// A second finger: whatever the first was doing is let go, and the two move the board.
		if (gesture?.kind === 'draw') requestPaint();
		dragAt = null;
		const [[a, pa], [b, pb]] = [...pointers.entries()];
		gesture = {
			kind: 'pinch',
			a,
			b,
			mid: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 },
			span: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
			start: view
		};
		panning = true;
	}

	function step(g: Extract<Gesture, { kind: 'draw' }>, from: Pt | null, to: Pt) {
		const ctx = front?.getContext('2d');
		if (!ctx) return;
		if (stale) readColors();
		ctx.save();
		toView(ctx);
		clipToBoard(ctx);
		paintStep(ctx, g, from, to, colors);
		ctx.restore();
	}

	function move(e: PointerEvent) {
		if (mode === 'eraser' && e.pointerType !== 'touch') ring = local(e);
		if (!pointers.has(e.pointerId) || !gesture) return;
		const rect = port!.getBoundingClientRect();
		const at = local(e, rect);
		pointers.set(e.pointerId, at);
		const g = gesture;
		switch (g.kind) {
			case 'draw': {
				if (g.id !== e.pointerId) return;
				// Every position the pointer passed through, not only one a frame.
				for (const each of e.getCoalescedEvents?.() ?? [e]) {
					const s = local(each, rect);
					const p = toBoard(view, s.x, s.y);
					const last = g.points[g.points.length - 1];
					if (Math.hypot(p.x - last.x, p.y - last.y) * view.k < 0.75) continue;
					g.points.push(p);
					step(g, last, p);
				}
				return;
			}
			case 'pan':
				if (g.id !== e.pointerId) return;
				view = clampView(
					{ k: g.start.k, x: g.start.x + at.x - g.from.x, y: g.start.y + at.y - g.from.y },
					size.w,
					size.h
				);
				return;
			case 'pinch': {
				const pa = pointers.get(g.a);
				const pb = pointers.get(g.b);
				if (!pa || !pb) return;
				const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
				const span = Math.hypot(pa.x - pb.x, pa.y - pb.y);
				const k = Math.min(
					MAX_ZOOM,
					Math.max(minZoom(size.w, size.h), (g.start.k * span) / g.span)
				);
				// The board point that was under the fingers' middle stays under it.
				const under = toBoard(g.start, g.mid.x, g.mid.y);
				view = clampView({ k, x: mid.x - under.x * k, y: mid.y - under.y * k }, size.w, size.h);
				return;
			}
			case 'press': {
				if (g.id !== e.pointerId || Math.hypot(at.x - g.at.x, at.y - g.at.y) < 6) return;
				if (g.note) {
					const p = toBoard(view, g.at.x, g.at.y);
					gesture = {
						kind: 'drag',
						id: g.id,
						note: g.note,
						grab: { x: p.x - g.note.x, y: p.y - g.note.y }
					};
				} else {
					gesture = { kind: 'pan', id: g.id, from: g.at, start: view };
					panning = true;
				}
				return move(e);
			}
			case 'drag': {
				if (g.id !== e.pointerId) return;
				const p = toBoard(view, at.x, at.y);
				dragAt = { id: g.note.id, ...placeNote(p.x - g.grab.x, p.y - g.grab.y) };
				return;
			}
		}
	}

	function up(e: PointerEvent) {
		if (!pointers.delete(e.pointerId)) return;
		pens.delete(e.pointerId);
		const g = gesture;
		if (!g) return;
		if (g.kind === 'pinch' || g.kind === 'done') {
			gesture = pointers.size ? { kind: 'done' } : null;
			panning = !!pointers.size;
			return;
		}
		if (g.id !== e.pointerId) return;
		gesture = null;
		panning = false;
		const cancelled = e.type === 'pointercancel';
		switch (g.kind) {
			case 'draw':
				if (!cancelled) {
					for (const points of keepLine(g.points, 0.5 / view.k))
						batch.add({ tool: g.tool, color: g.color, width: g.width, points });
				}
				requestPaint();
				return;
			case 'press':
				if (cancelled) return;
				if (g.note) startEditing(g.note);
				else if (mode === 'note') {
					const p = toBoard(view, g.at.x, g.at.y);
					startNote(p);
				} else if (g.other) pointOut(g.other);
				else pointAt(toBoard(view, g.at.x, g.at.y));
				return;
			case 'drag':
				if (!cancelled && dragAt) {
					store.editNote(g.note.id, { at: dragAt });
					keepWords(g.note.id, { ...g.note, x: dragAt.x, y: dragAt.y });
				}
				dragAt = null;
				return;
		}
	}

	function wheel(e: WheelEvent) {
		e.preventDefault();
		cancelAnimationFrame(tween);
		const at = local(e);
		const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.h : 1;
		if (e.ctrlKey || e.metaKey) {
			// A pinch on a trackpad comes as Ctrl and a small scroll; a mouse wheel's steps are bigger.
			const by = Math.max(-60, Math.min(60, e.deltaY * unit));
			view = zoomAround(view, Math.exp(-by * 0.01), at.x, at.y, size.w, size.h);
		} else {
			const sideways = e.shiftKey && !e.deltaX;
			const dx = (sideways ? e.deltaY : e.deltaX) * unit;
			const dy = (sideways ? 0 : e.deltaY) * unit;
			view = clampView({ k: view.k, x: view.x - dx, y: view.y - dy }, size.w, size.h);
		}
	}

	/** Safari pinches on a trackpad as a gesture, not as a scroll. */
	let gestureScale = 1;
	type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };
	function gestureStart(e: Event) {
		e.preventDefault();
		gestureScale = 1;
	}
	function gestureChange(e: Event) {
		e.preventDefault();
		// On a touch screen the fingers are already moving the board.
		if (pointers.size) return;
		const g = e as GestureEvent;
		const at = local(g);
		view = zoomAround(view, g.scale / gestureScale, at.x, at.y, size.w, size.h);
		gestureScale = g.scale;
	}

	/* ── Notes ── */

	/** The note being written, kept with those that were refused (src/lib/forum/unsent.svelte.ts). */
	const editing = $derived(unsent.note);
	let editor = $state<HTMLTextAreaElement>();
	let barSize = $state({ w: 0, h: 0 });

	/** The notes as drawn: the one being moved where it is being moved to, the one being written left to its editor. */
	const shown = $derived(
		notes
			.filter((n) => n.id !== editing?.id)
			.map((n) => (dragAt?.id === n.id ? { ...n, x: dragAt.x, y: dragAt.y } : n))
	);

	/** Where the bar under the note being written goes: below it, or above it when there is no room below. */
	const barAt = $derived.by(() => {
		if (!editing) return null;
		const left = view.x + editing.x * view.k;
		const top = view.y + editing.y * view.k;
		const below = top + NOTE * view.k + 8;
		return {
			left: Math.max(8, Math.min(size.w - barSize.w - 8, left)),
			top: below + barSize.h + 8 <= size.h ? below : Math.max(8, top - barSize.h - 8)
		};
	});

	function openEditor(next: NoteDraft) {
		if (unsent.note) finishEditing();
		pointed = null;
		unsent.note = next;
		// The keyboard comes up only for a field focused while the tap is still being handled.
		flushSync();
		editor?.focus({ preventScroll: true });
		const len = editor?.value.length ?? 0;
		editor?.setSelectionRange(len, len);
		bringNear(next);
	}

	/** Bring a note close enough to write on, and clear of a phone's keyboard. */
	function bringNear(next: Pt) {
		const box = { x: next.x, y: next.y, w: NOTE, h: NOTE };
		const left = view.x + box.x * view.k;
		const top = view.y + box.y * view.k;
		const inView =
			left >= 0 &&
			top >= 0 &&
			left + NOTE * view.k <= size.w &&
			top + NOTE * view.k <= size.h * (display.phone ? 0.55 : 1);
		if (view.k < 0.9 || !inView)
			animateTo(
				frameBox(box, size.w, size.h, CELL * 1.5, Math.max(1, view.k), display.phone ? 0.3 : 0.45)
			);
	}

	function startNote(at: Pt) {
		const { x, y } = placeNote(at.x - NOTE / 2, at.y - NOTE / 2);
		// As in other boards: once the note is up, the next press is not another note.
		mode = 'move';
		openEditor({ id: null, x, y, text: '', color: noteColor });
	}

	/** A note from the keyboard: in the middle of what is in view. */
	function noteHere() {
		mode = 'note';
		startNote(toBoard(view, size.w / 2, size.h / 2));
	}

	function startEditing(note: Note) {
		openEditor({ id: note.id, x: note.x, y: note.y, text: note.text, color: note.color });
	}

	/** If a write to one of the member's notes is refused, its words are not lost with it. */
	function keepWords(id: string, was: NoteDraft) {
		store.ifRefused(id, () => {
			const there = store.db.notes.find((n) => n.id === id);
			unsent.giveBackNote(id, was, there);
		});
	}

	// A refused note goes back in the editor once no other is in it: here, or when the board is next
	// opened. The caret stays where it is, since the member may be writing something else.
	$effect(() => {
		if (!size.w) return;
		const next = unsent.nextNote();
		if (next && !gesture) untrack(() => bringNear(next));
	});

	/** Done writing: a new note goes up if it says anything, a changed one is saved. */
	function finishEditing() {
		const was = unsent.note;
		unsent.note = null;
		if (!was) return;
		const text = was.text.trim();
		if (!was.id) {
			const id = store.addNote(was.text, { x: was.x, y: was.y }, was.color);
			if (id) keepWords(id, was);
			noteColor = was.color;
			return;
		}
		const before = notes.find((n) => n.id === was.id);
		if (before && text && (before.text !== text || before.color !== was.color)) {
			store.editNote(was.id, { text: was.text, color: was.color });
			keepWords(was.id, was);
		}
	}

	function removeEditing() {
		if (editing?.id) store.removeNote(editing.id);
		unsent.note = null;
	}

	function editorKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			// An empty new note is let go; anything written is kept.
			if (editing && !editing.id && !editing.text.trim()) unsent.note = null;
			else finishEditing();
		} else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			finishEditing();
		}
	}

	/* ── What someone else put up ── */

	/** Someone else's note or drawing, pressed with the Move tool, and where on the board it was pressed. */
	let pointed = $state.raw<{ kind: 'note' | 'drawing'; id: string; at: Pt } | null>(null);
	let tagSize = $state({ w: 0, h: 0 });

	/** What was pressed, as it is now: null once it has been taken down or hidden. */
	const about = $derived.by(() => {
		const p = pointed;
		if (p?.kind === 'note') {
			const note = notes.find((n) => n.id === p.id);
			return note
				? {
						...p,
						by: note.by,
						at: { x: note.x, y: note.y + NOTE },
						line: 'Note by',
						what: 'this note'
					}
				: null;
		}
		const drawing = p && drawings.find((d) => d.id === p.id);
		return drawing ? { ...p, by: drawing.by, line: 'Drawn by', what: 'this drawing' } : null;
	});

	/** Where its bar goes: under it, and always in the window over the board. */
	const tagAt = $derived(
		about && {
			left: Math.max(8, Math.min(size.w - tagSize.w - 8, view.x + about.at.x * view.k)),
			top: Math.max(8, Math.min(size.h - tagSize.h - 8, view.y + about.at.y * view.k + 8))
		}
	);

	const pointOut = (note: Note) => (pointed = { kind: 'note', id: note.id, at: note });

	/** A press on the board itself: on what someone else drew there, or on nothing, which puts the bar away. */
	function pointAt(at: Pt) {
		const drawing = drawingAt(drawings, at, 8 / view.k);
		pointed = drawing && drawing.by.id !== me?.id ? { kind: 'drawing', id: drawing.id, at } : null;
	}

	/* ── Tools and keys ── */

	function pick(next: Mode, e?: MouseEvent) {
		if (editing) finishEditing();
		pointed = null;
		mode = next;
		ring = null;
		// Chosen from the keyboard, the note tool puts a note up straight away: there is no pointer to place it with.
		if (next === 'note' && e && e.detail === 0) noteHere();
	}

	function undo() {
		batch.undo();
	}

	const mod =
		typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)
			? '⌘'
			: 'Ctrl';

	const typing = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

	function keydown(e: KeyboardEvent) {
		if (typing(e.target) || document.querySelector('dialog[open]')) return;
		const key = e.key.toLowerCase();
		if ((e.metaKey || e.ctrlKey) && key === 'z' && !e.shiftKey) {
			e.preventDefault();
			undo();
			return;
		}
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		// Escape puts away the bar's own menu first, if that is open.
		if (e.key === 'Escape' && !port?.querySelector(':popover-open')) pointed = null;
		if (e.key === ' ') {
			// Space held down moves the board, as in other drawing tools.
			if (!(e.target instanceof HTMLButtonElement)) e.preventDefault();
			space = true;
		} else if (!keys.letters) {
			// Single keys are turned off (Settings, Keyboard shortcuts): the tools are pressed instead.
			return;
		} else if (KEYS[key]) {
			pick(KEYS[key]);
		} else if (key === 's' || key === 'n') {
			pick('note');
		} else if (key === '+' || key === '=') {
			zoomBy(1.25);
		} else if (key === '-' || key === '_') {
			zoomBy(0.8);
		} else if (key === '0') {
			fit();
		}
	}

	function keyup(e: KeyboardEvent) {
		if (e.key === ' ') space = false;
	}

	// The board's own keys are its own while it is open: the site's shortcuts leave them alone (src/lib/keys).
	$effect(() => keys.claim('whiteboard'));

	onMount(() => {
		const el = port!;
		const flush = () => batch.flush();
		const hidden = () => document.visibilityState === 'hidden' && batch.flush();
		// Space let go of in another window is not heard here.
		const away = () => (space = false);
		const cancelMenu = (e: Event) => {
			if (mode === 'marker' || mode === 'eraser') e.preventDefault();
		};
		el.addEventListener('wheel', wheel, { passive: false });
		el.addEventListener('gesturestart', gestureStart);
		el.addEventListener('gesturechange', gestureChange);
		el.addEventListener('contextmenu', cancelMenu);
		window.addEventListener('keydown', keydown);
		window.addEventListener('keyup', keyup);
		window.addEventListener('blur', away);
		window.addEventListener('pagehide', flush);
		document.addEventListener('visibilitychange', hidden);
		return () => {
			el.removeEventListener('wheel', wheel);
			el.removeEventListener('gesturestart', gestureStart);
			el.removeEventListener('gesturechange', gestureChange);
			el.removeEventListener('contextmenu', cancelMenu);
			window.removeEventListener('keydown', keydown);
			window.removeEventListener('keyup', keyup);
			window.removeEventListener('blur', away);
			window.removeEventListener('pagehide', flush);
			document.removeEventListener('visibilitychange', hidden);
			cancelAnimationFrame(frame);
			cancelAnimationFrame(tween);
			// Leaving the room: what is waiting is written now, and a note being written is kept.
			finishEditing();
			batch.flush();
		};
	});
</script>

{#snippet tools()}
	<div class="group" role="group" aria-label="Tool">
		{#each MODES as m (m.id)}
			<button
				class="btn tool"
				data-size="small"
				type="button"
				aria-pressed={mode === m.id}
				aria-label={m.name}
				title={keys.letters ? `${m.name} (${m.key})` : m.name}
				onclick={(e) => pick(m.id, e)}
			>
				<Icon name={m.id} />
				<span class="word">{m.name}</span>
			</button>
		{/each}
	</div>
	<button
		class="btn tool"
		data-size="small"
		type="button"
		aria-label="Undo your last stroke"
		title="Undo your last stroke ({mod}+Z)"
		disabled={!canUndo}
		onclick={undo}
	>
		<Icon name="undo" />
		<span class="word">Undo</span>
	</button>
	{#if display.phone}
		<button
			class="btn tool"
			data-size="small"
			type="button"
			aria-label="Show everything on the board"
			onclick={fit}
		>
			<Icon name="fit" />
		</button>
	{/if}
{/snippet}

{#snippet options()}
	{#if mode === 'marker'}
		<div class="group" role="group" aria-label="Marker colour">
			{#each INKS as each (each)}
				<button
					class="swatch"
					type="button"
					aria-pressed={ink === each}
					aria-label={inkName(each)}
					title={inkName(each)}
					style:--ink={cssInk(each)}
					onclick={() => (ink = each)}
				>
					<i></i>
				</button>
			{/each}
		</div>
	{:else if mode === 'note'}
		<div class="group" role="group" aria-label="Note colour">
			{#each NOTE_COLORS as each (each)}
				<button
					class="swatch square"
					type="button"
					aria-pressed={noteColor === each}
					aria-label={inkName(each)}
					title={inkName(each)}
					style:--ink={cssInk(each)}
					onclick={() => (noteColor = each)}
				>
					<i></i>
				</button>
			{/each}
		</div>
	{/if}
	{#if mode === 'marker' || mode === 'eraser'}
		{const tool = $derived(mode)}
		<div class="group" role="group" aria-label="{tool === 'marker' ? 'Marker' : 'Eraser'} size">
			{#each WIDTHS[tool].offered as width, i (width)}
				<button
					class="swatch size"
					type="button"
					aria-pressed={widths[tool] === width}
					aria-label={SIZES[tool][i]}
					title={SIZES[tool][i]}
					data-tool={tool}
					style:--dot="{[5, 9, 14][i]}px"
					onclick={() => (widths[tool] = width)}
				>
					<i></i>
				</button>
			{/each}
		</div>
	{/if}
	{#if mode === 'note'}
		<p class="small muted tip">Press the board to put a note there.</p>
	{:else if mode === 'eraser'}
		<p class="small muted tip">Rubs out earlier ink, anyone’s. Nobody’s records change.</p>
	{:else if mode === 'move'}
		<p class="small muted tip">
			Drag to move. Press your notes to change them, others’ work to report it.
		</p>
	{/if}
{/snippet}

{#snippet zoom()}
	<div class="group" role="group" aria-label="Zoom">
		<button
			class="btn tool"
			data-size="small"
			type="button"
			aria-label="Zoom out"
			disabled={view.k <= minZoom(size.w, size.h) + 1e-6}
			onclick={() => zoomBy(0.8)}
		>
			<Icon name="minus" />
		</button>
		<button
			class="btn tool pct mono"
			data-size="small"
			type="button"
			aria-label="Zoom to full size"
			title="Full size"
			onclick={() => zoomBy(1 / view.k)}
		>
			{Math.round(view.k * 100)}%
		</button>
		<button
			class="btn tool"
			data-size="small"
			type="button"
			aria-label="Zoom in"
			disabled={view.k >= MAX_ZOOM - 1e-6}
			onclick={() => zoomBy(1.25)}
		>
			<Icon name="plus" />
		</button>
		<button
			class="btn tool"
			data-size="small"
			type="button"
			aria-label="Show everything on the board"
			title={keys.letters ? 'Show everything (0)' : 'Show everything'}
			onclick={fit}
		>
			<Icon name="fit" />
			<span class="word">Fit</span>
		</button>
	</div>
{/snippet}

<div class="whiteboard">
	<div class="bar">
		<DockTools label="Whiteboard tools">{@render tools()}</DockTools>
		{#if !display.phone}
			<span class="rule" aria-hidden="true"></span>
			{@render options()}
			<div class="end">{@render zoom()}</div>
		{/if}
	</div>

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="port card"
		bind:this={port}
		data-mode={mode}
		data-panning={panning || undefined}
		data-space={space || undefined}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		onpointerleave={() => (ring = null)}
	>
		<canvas class="layer" bind:this={back} aria-hidden="true"></canvas>
		<canvas class="layer" bind:this={front} aria-hidden="true"></canvas>

		<div
			class="notes"
			data-live={mode === 'move' || mode === 'note' ? '' : undefined}
			style:transform="translate({view.x}px, {view.y}px) scale({view.k})"
		>
			{#each shown as note (note.id)}
				{#if mine(note)}
					<!-- A press is handled with the board's (to tell it from a drag); this click is the keyboard's. -->
					<button
						type="button"
						class="note"
						data-note={note.id}
						data-own=""
						data-moving={dragAt?.id === note.id || undefined}
						style:left="{note.x}px"
						style:top="{note.y}px"
						style:--note={cssInk(note.color)}
						aria-label="Your note: {note.text}. Change it."
						onclick={(e) => e.detail === 0 && startEditing(note)}
					>
						<span class="text" style:font-size="{noteFont(note.text)}px">{note.text}</span>
						<span class="by">{note.by.name}</span>
					</button>
				{:else}
					<!-- As with their own, the board takes a press and this click is the keyboard's. -->
					<button
						type="button"
						class="note"
						data-note={note.id}
						style:left="{note.x}px"
						style:top="{note.y}px"
						style:--note={cssInk(note.color)}
						aria-label="Note by {note.by.name}: {note.text}. More about it."
						onclick={(e) => e.detail === 0 && pointOut(note)}
					>
						<span class="text" style:font-size="{noteFont(note.text)}px">{note.text}</span>
						<span class="by">{note.by.name}</span>
					</button>
				{/if}
			{/each}

			{#if editing}
				<div
					class="note editing"
					style:left="{editing.x}px"
					style:top="{editing.y}px"
					style:--note={cssInk(editing.color)}
					onpointerdown={(e) => e.stopPropagation()}
				>
					<label class="sr-only" for="note-text">
						{editing.id ? 'Change your note' : 'Your note'}
					</label>
					<textarea
						id="note-text"
						bind:this={editor}
						bind:value={editing.text}
						maxlength={NOTE_TEXT}
						placeholder="Write something"
						style:font-size="{noteFont(editing.text)}px"
						onkeydown={editorKey}></textarea>
					<span class="by">{store.me?.name ?? ''}</span>
				</div>
			{/if}
		</div>

		{#if editing && barAt}
			<div
				class="editbar"
				role="group"
				aria-label="Note"
				bind:clientWidth={barSize.w}
				bind:clientHeight={barSize.h}
				style:left="{barAt.left}px"
				style:top="{barAt.top}px"
				onpointerdown={(e) => e.stopPropagation()}
			>
				<div class="group" role="group" aria-label="Note colour">
					{#each NOTE_COLORS as each (each)}
						<button
							class="swatch square"
							type="button"
							aria-pressed={editing.color === each}
							aria-label={inkName(each)}
							title={inkName(each)}
							style:--ink={cssInk(each)}
							onclick={() => {
								if (editing) editing.color = each;
								editor?.focus({ preventScroll: true });
							}}
						>
							<i></i>
						</button>
					{/each}
				</div>
				{#if editing.id}
					<button
						class="btn"
						data-size="small"
						data-kind="quiet"
						type="button"
						onclick={removeEditing}
					>
						Take down
					</button>
				{/if}
				<button
					class="btn"
					data-size="small"
					data-kind="primary"
					type="button"
					onclick={finishEditing}
				>
					{editing.id ? 'Save' : 'Put it up'}
				</button>
			</div>
		{/if}

		{#if about && tagAt && me && !editing}
			<div
				class="editbar"
				role="group"
				aria-label="{about.line} {about.by.name}"
				bind:clientWidth={tagSize.w}
				bind:clientHeight={tagSize.h}
				style:left="{tagAt.left}px"
				style:top="{tagAt.top}px"
				onpointerdown={(e) => e.stopPropagation()}
			>
				<span class="small">{about.line} <b>{about.by.name}</b></span>
				{#key about.id}
					<ModMenu
						collection={COLLECTIONS[about.kind]}
						id={about.id}
						by={about.by}
						what={about.what}
					/>
				{/key}
			</div>
		{/if}

		{#if ring && mode === 'eraser'}
			<i
				class="ring"
				aria-hidden="true"
				style:left="{ring.x}px"
				style:top="{ring.y}px"
				style:--d="{widths.eraser * view.k}px"
			></i>
		{/if}

		{#if display.phone}
			<div class="float">{@render options()}</div>
		{/if}

		{#if empty && !editing}
			<p class="empty">Nothing on the board yet. Pick the marker and draw, or put a note up.</p>
		{/if}

		<p class="sr-only" role="status">
			{notes.length === 1 ? '1 note' : `${notes.length} notes`} and {strokeCount === 1
				? '1 stroke'
				: `${strokeCount} strokes`} on the board.
		</p>
	</div>

	<p class="small muted help">
		Scroll to move round the board, or hold Space and drag. Pinch, or {mod} and scroll, to zoom. Keys:
		M marker, E eraser, S note, H move, {mod}+Z undo.
	</p>
</div>

<style>
	.whiteboard {
		display: grid;
		gap: 8px;
	}

	.bar {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--cell);
		flex-wrap: wrap;
	}

	.group {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.tool {
		gap: 6px;
	}

	.rule {
		width: 1px;
		height: 24px;
		background: var(--border-medium);
	}

	.end {
		margin-left: auto;
	}

	.pct {
		min-width: 56px;
		font-variant-numeric: tabular-nums;
	}

	/* Takes what room the bar has left and no more, so a long tip is cut short rather than
	   pushing the zoom buttons onto a second line. */
	.tip {
		flex: 1 1 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}

	.swatch {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-subtle);
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.swatch:hover {
			border-color: var(--border-strong);
		}
	}

	.swatch[aria-pressed='true'] {
		border-color: var(--room);
		box-shadow: inset 0 0 0 1px var(--room);
	}

	.swatch i {
		width: 16px;
		height: 16px;
		background: var(--ink);
		border-radius: 50%;
	}

	.swatch.square i {
		width: 18px;
		height: 18px;
		background: color-mix(in srgb, var(--ink) var(--note-mix), var(--bg-elevated));
		border: 2px solid var(--ink);
		border-radius: 2px;
	}

	.swatch.size i {
		width: var(--dot);
		height: var(--dot);
		background: var(--text-primary);
	}

	.swatch.size[data-tool='eraser'] i {
		background: none;
		border: 1.5px solid var(--text-primary);
	}

	.port {
		position: relative;
		/*
		 * What is left of the window under the site's bar: less the room's name and the
		 * space under it (three cells), the tools (one), the paper's foot (two), and the
		 * line of help under the board with the gaps round it.
		 */
		height: calc(var(--window-h) - var(--bar-h) - var(--cell) * 6 - 2.5rem);
		min-height: calc(var(--cell) * 8);
		overflow: hidden;
		background: var(--bg-tertiary);
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		cursor: crosshair;
	}

	.port[data-mode='move'] {
		cursor: grab;
	}

	.port[data-mode='note'] {
		cursor: cell;
	}

	.port[data-mode='eraser'] {
		cursor: none;
	}

	.port[data-space] {
		cursor: grab;
	}

	.port[data-panning] {
		cursor: grabbing;
	}

	.layer {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.notes {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		transform-origin: 0 0;
		pointer-events: none;
	}

	.note {
		position: absolute;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 6px;
		width: 240px;
		height: 240px;
		padding: 18px 18px 14px;
		color: var(--text-primary);
		background: color-mix(in srgb, var(--note) var(--note-mix), var(--bg-elevated));
		border: var(--edge) solid color-mix(in srgb, var(--note) 55%, var(--bg-elevated));
		border-top: 8px solid var(--note);
		border-radius: 3px;
		font: inherit;
		text-align: left;
		pointer-events: none;
	}

	.notes[data-live] .note[data-own] {
		pointer-events: auto;
		cursor: pointer;
	}

	.notes[data-live] .note {
		pointer-events: auto;
	}

	.note[data-moving] {
		cursor: grabbing;
		box-shadow: var(--shadow-pop);
	}

	.note .text {
		display: block;
		overflow: hidden;
		line-height: 1.25;
		font-weight: 600;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.by {
		overflow: hidden;
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: 12px;
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.note.editing {
		pointer-events: auto;
		box-shadow: var(--shadow-pop);
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.note textarea {
		width: 100%;
		height: 100%;
		padding: 0;
		font-weight: 600;
		line-height: 1.25;
		background: none;
		border: 0;
		outline: none;
		resize: none;
		user-select: text;
		-webkit-user-select: text;
	}

	.note textarea::placeholder {
		color: var(--text-tertiary);
	}

	.editbar {
		position: absolute;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		cursor: auto;
	}

	.ring {
		position: absolute;
		width: max(6px, var(--d));
		height: max(6px, var(--d));
		border: 1.5px solid var(--text-primary);
		border-radius: 50%;
		box-shadow: 0 0 0 1px var(--bg-elevated);
		transform: translate(-50%, -50%);
		pointer-events: none;
	}

	.empty {
		position: absolute;
		inset: auto 16px 16px;
		text-align: center;
		color: var(--text-tertiary);
		pointer-events: none;
	}

	.help {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* A tablet: the tool buttons lose their words so the bar stays on one line. */
	@media (max-width: 960px) {
		.word {
			display: none;
		}
	}

	/*
	 * A phone: the tools are on the dock, what goes with the tool floats at the top of the board,
	 * and the board has the rest of the window, down to the dock (RoomShell's `fill`).
	 */
	@media (max-width: 760px) {
		.whiteboard {
			flex: 1;
			grid-template-rows: minmax(0, 1fr);
			min-height: 0;
		}

		.bar {
			display: none;
		}

		.word {
			display: none;
		}

		.port {
			height: auto;
			min-height: 0;
		}

		.float {
			position: absolute;
			top: 8px;
			left: 8px;
			right: 8px;
			display: flex;
			flex-wrap: wrap;
			gap: 6px;
			pointer-events: none;
		}

		.float > :global(*) {
			pointer-events: auto;
		}

		.float .group {
			padding: 4px;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-medium);
			border-radius: var(--radius-control);
		}

		.float .tip {
			display: none;
		}

		.swatch {
			width: 36px;
			height: 36px;
		}

		.help {
			display: none;
		}
	}
</style>
