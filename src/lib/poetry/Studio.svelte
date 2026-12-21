<script lang="ts">
	import { tick } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { POEM_NAME, POEM_TILES, store } from '#lib/data/store.svelte.ts';
	import type { PoemTile } from '#lib/data/types.ts';
	import { count } from '#lib/data/text.ts';
	import daily from './daily.json';
	import { dayName, type DailyFile, type DailyPost } from './daily.ts';
	import { dropDraft, keepDraft, readDraft, type Placed } from './kept.ts';
	import { FIELD, measureBoard, onField, poemText } from './layout.ts';
	import { nextSpot, tiltOf, type Drawn } from './place.ts';
	import {
		authorPosts,
		bskyLink,
		dayPost,
		SourceError,
		type Post,
		type WordsFrom
	} from './sources.ts';
	import { kitFromDay, kitFromPosts, shuffle, type KitTile } from './words.ts';
	import './tiles.css';

	/**
	 * The studio: a kit of word tiles cut from posts, a field to put them on,
	 * and a button to hang what they make on the wall.
	 *
	 * A tile is put on the field by dragging it there, or by pressing it,
	 * which puts it after the last tile, on its row or the next. On the
	 * field it is dragged to move it, or moved with the arrow keys; dragged
	 * off the field, or sent back with Delete, it goes back to the heap.
	 *
	 * What is on the field, and its name, are kept in this browser as they
	 * change (./kept.ts), one draft for each source of words.
	 */

	let {
		source,
		day,
		onhung
	}: {
		source: WordsFrom;
		/** Today, as days since 1970 by the visitor's clock (dayOf in src/lib/data/prompts.ts). */
		day: number;
		/** Called with the new poem's id once it is on the wall. */
		onhung: (id: string) => void;
	} = $props();

	const today = $derived(dayName(day));
	const key = $derived(
		source.kind === 'day' ? `day:${today}` : source.kind === 'mine' ? 'me' : `h:${source.handle}`
	);

	/* ── The words ── */

	type Got =
		| { kind: 'loading' }
		| { kind: 'day'; post: Post; entry: DailyPost }
		| { kind: 'author'; posts: Post[] }
		| { kind: 'failed'; message: string };

	let got = $state<Got>({ kind: 'loading' });
	let kit = $state<KitTile[]>([]);
	let placed = $state<Record<string, Placed>>({});
	let name = $state('');
	/** Set once the kit is there, so that an empty field is not kept over a draft before it is read. */
	let ready = $state(false);

	$effect(() => {
		const did = account.did;
		const wanted = source;
		const at = key;
		const date = today;
		if (!did) return;
		const stop = new AbortController();
		got = { kind: 'loading' };
		ready = false;
		const kept = readDraft(did, at);
		const load = async (): Promise<{ got: Got; dealt: KitTile[] }> => {
			if (wanted.kind === 'day') {
				const found = await dayPost(day, daily as DailyFile, stop.signal);
				if (!found) {
					return {
						got: {
							kind: 'failed',
							message:
								'Today’s post couldn’t be read from Bluesky just now. Try again in a moment, or use your own posts.'
						},
						dealt: []
					};
				}
				return { got: { kind: 'day', ...found }, dealt: kitFromDay(found.post, date) };
			}
			const posts = await authorPosts(wanted.kind === 'mine' ? did : wanted.handle, stop.signal);
			return { got: { kind: 'author', posts }, dealt: kitFromPosts(posts) };
		};
		load().then(
			(out) => {
				if (stop.signal.aborted) return;
				got = out.got;
				kit = kept?.kit.length ? kept.kit : out.dealt;
				placed = kept?.kit.length ? kept.placed : {};
				name = kept?.name ?? '';
				ready = !!kit.length;
			},
			(e: unknown) => {
				if (stop.signal.aborted) return;
				got = {
					kind: 'failed',
					message:
						e instanceof SourceError && e.why !== 'unreachable'
							? e.message
							: 'Those posts couldn’t be read from Bluesky just now. Try again in a moment.'
				};
				// What was being made from them is still here to finish.
				if (kept?.kit.length) {
					kit = kept.kit;
					placed = kept.placed;
					name = kept.name;
					ready = true;
				}
			}
		);
		return () => stop.abort();
	});

	// Keep what is being made, a moment after it changes.
	$effect(() => {
		const did = account.did;
		if (!did || !ready) return;
		const draft = { kit: $state.snapshot(kit), placed: $state.snapshot(placed), name };
		const at = key;
		const timer = setTimeout(() => {
			if (Object.keys(draft.placed).length || draft.name.trim()) keepDraft(did, at, draft);
			else dropDraft(did, at);
		}, 300);
		return () => clearTimeout(timer);
	});

	const heap = $derived(kit.filter((t) => !placed[t.id]));
	const onField_ = $derived(kit.filter((t) => placed[t.id]));
	const full = $derived(onField_.length >= POEM_TILES);
	const reads = $derived(
		poemText(onField_.map((t) => ({ word: t.word, fragment: t.fragment, ...placed[t.id] })))
	);

	/* ── Putting tiles down ── */

	let studio = $state<HTMLElement>();
	let field = $state<HTMLElement>();
	let heapList = $state<HTMLElement>();

	const tileEl = (root: HTMLElement | undefined, id: string) =>
		root?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) ?? null;

	/** What is on the field as drawn, in pixels from its corner. */
	function drawn(): Drawn[] {
		if (!field) return [];
		const box = field.getBoundingClientRect();
		return onField_.flatMap((t) => {
			const el = tileEl(field, t.id);
			if (!el) return [];
			const r = el.getBoundingClientRect();
			return [
				{
					cx: r.left + r.width / 2 - box.left,
					cy: r.top + r.height / 2 - box.top,
					w: r.width,
					h: r.height
				}
			];
		});
	}

	/** A centre in pixels from the field's corner, as thousandths, kept so the tile stays on it. */
	function toField(cx: number, cy: number, w: number, h: number): { x: number; y: number } {
		const box = field!.getBoundingClientRect();
		const x = Math.min(box.width - w / 2, Math.max(w / 2, cx));
		const y = Math.min(box.height - h / 2, Math.max(h / 2, cy));
		return { x: onField((x / box.width) * FIELD), y: onField((y / box.height) * FIELD) };
	}

	/** Put a tile from the heap after the last one on the field, and keep the keyboard in the heap. */
	async function putNext(tile: KitTile, el: HTMLElement) {
		if (!field || full) return;
		const box = field.getBoundingClientRect();
		const { width: w, height: h } = el.getBoundingClientRect();
		const at = heap.indexOf(tile);
		const spot = nextSpot(drawn(), w, h, box.width, box.height);
		placed[tile.id] = { ...toField(spot.cx, spot.cy, w, h), rot: tiltOf(tile.id) };
		if (document.activeElement !== el) return;
		await tick();
		const buttons = heapList?.querySelectorAll<HTMLElement>('button[data-id]');
		(buttons?.[Math.min(at, buttons.length - 1)] ?? field).focus();
	}

	async function putBack(tile: KitTile) {
		const order = onField_;
		const at = order.indexOf(tile);
		delete placed[tile.id];
		await tick();
		const next = order[at + 1] ?? order[at - 1];
		const el = next && next !== tile ? tileEl(field, next.id) : null;
		(el ?? field)?.focus();
	}

	function nudge(e: KeyboardEvent, tile: KitTile) {
		const step = e.shiftKey ? 50 : 10;
		const moves: Record<string, [number, number]> = {
			ArrowLeft: [-step, 0],
			ArrowRight: [step, 0],
			ArrowUp: [0, -step],
			ArrowDown: [0, step]
		};
		if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			void putBack(tile);
			return;
		}
		const move = moves[e.key];
		const at = placed[tile.id];
		if (!move || !at) return;
		e.preventDefault();
		placed[tile.id] = { ...at, x: onField(at.x + move[0]), y: onField(at.y + move[1]) };
	}

	/* ── Dragging ── */

	type Drag = {
		tile: KitTile;
		from: 'heap' | 'field';
		pointer: number;
		startX: number;
		startY: number;
		/** From the pointer to the tile's centre, in pixels. */
		offX: number;
		offY: number;
		w: number;
		h: number;
		/** Where the tile's centre is now, in pixels from the studio's corner. */
		x: number;
		y: number;
		moved: boolean;
	};

	let drag = $state<Drag | null>(null);
	/** Set when a drag ends, so the press that ended it does not count as pressing the tile too. */
	let dragged = false;
	/** How far a pointer moves before a press is a drag. */
	const SLOP = 5;

	function down(e: PointerEvent, tile: KitTile, from: Drag['from']) {
		if (e.button !== 0 || !studio || (from === 'heap' && full)) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		drag = {
			tile,
			from,
			pointer: e.pointerId,
			startX: e.clientX,
			startY: e.clientY,
			offX: r.left + r.width / 2 - e.clientX,
			offY: r.top + r.height / 2 - e.clientY,
			w: r.width,
			h: r.height,
			x: 0,
			y: 0,
			moved: false
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer || !studio) return;
		if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < SLOP) return;
		const box = studio.getBoundingClientRect();
		drag.moved = true;
		drag.x = e.clientX + drag.offX - box.left;
		drag.y = e.clientY + drag.offY - box.top;
	}

	function up(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.pointer) return;
		const { tile, from, moved, offX, offY, w, h } = drag;
		stop();
		if (!moved || !field) return;
		dragged = true;
		const box = field.getBoundingClientRect();
		const cx = e.clientX + offX - box.left;
		const cy = e.clientY + offY - box.top;
		if (cx >= 0 && cy >= 0 && cx <= box.width && cy <= box.height) {
			placed[tile.id] = { ...toField(cx, cy, w, h), rot: placed[tile.id]?.rot ?? tiltOf(tile.id) };
		} else if (from === 'field') {
			delete placed[tile.id];
		}
	}

	function cancel(e: PointerEvent) {
		if (drag && e.pointerId === drag.pointer) stop();
	}

	function stop() {
		drag = null;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', cancel);
	}

	$effect(() => stop);

	/** A press on a tile, unless it ended a drag. */
	function pressed(): boolean {
		if (!dragged) return true;
		dragged = false;
		return false;
	}

	/* ── The kit ── */

	let deal = 0;

	function shuffleHeap() {
		kit = [...onField_, ...shuffle(heap)];
	}

	/** A new kit from the same posts, keeping what is on the field. */
	function newWords() {
		if (got.kind !== 'author') return;
		deal += 1;
		const fresh = kitFromPosts(got.posts).map((t) => ({ ...t, id: `n${deal}.${t.id}` }));
		kit = [...onField_, ...fresh];
	}

	function clearField() {
		placed = {};
	}

	/* ── Hanging it ── */

	function hang(e: SubmitEvent) {
		e.preventDefault();
		if (!field || !onField_.length) return;
		const box = field.getBoundingClientRect();
		const els = onField_.flatMap((t) => tileEl(field, t.id) ?? []);
		const boxes = els.map((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
		});
		const font = els[0] ? parseFloat(getComputedStyle(els[0]).fontSize) : 0;
		const tiles: PoemTile[] = onField_.map((t) => ({
			word: t.word,
			fragment: t.fragment,
			...placed[t.id],
			src: t.sources
		}));
		const id = store.addPoem({
			name,
			tiles,
			board: measureBoard(boxes, box.width, box.height, font),
			day: source.kind === 'day' ? today : null
		});
		if (!id) return;
		if (account.did) dropDraft(account.did, key);
		placed = {};
		name = '';
		onhung(id);
	}

	/* ── Saying where the words are from ── */

	const whose = $derived(source.kind === 'member' ? `@${source.handle}’s` : 'your');

	const dateOf = (date: string) =>
		new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
</script>

<div class="studio" bind:this={studio}>
	{#if got.kind === 'day'}
		{const post = $derived(got.post)}
		<figure class="source">
			<blockquote class="said">{post.text}</blockquote>
			<figcaption class="small">
				{#if post.author.avatar}
					<img src={post.author.avatar} alt="" width="22" height="22" loading="lazy" />
				{/if}
				<span>
					<strong>{post.author.displayName?.trim() || `@${post.author.handle}`}</strong>
					<span class="muted">@{post.author.handle}</span>
				</span>
				<span class="muted">Top Chicken on {dateOf(got.entry.crowned)}</span>
				<a
					href={client.link(bskyLink(post.uri, post.author.handle))}
					rel="noopener noreferrer"
					target="_blank"
				>
					Open on Bluesky
				</a>
			</figcaption>
		</figure>
		<p class="small muted how">
			Today’s post is the same for everyone. Every word in it is here, up to two of each, with a few
			small words and endings. A new one comes at midnight.
		</p>
	{:else if got.kind === 'author'}
		<p class="small muted how">
			{kit.length} tiles from {whose} last {count(got.posts.length, 'post')}: the words used most,
			and some used once, with a few small words and endings. Deal new words to get others.
		</p>
	{:else if got.kind === 'failed'}
		<p class="failed" role="status">{got.message}</p>
	{:else}
		<p class="small muted how" aria-busy="true">
			{source.kind === 'day' ? 'Reading today’s post…' : 'Reading the posts…'}
		</p>
	{/if}

	{#if ready}
		<div class="bench">
			<div class="board">
				<div
					class="plot poem-paper"
					bind:this={field}
					tabindex="-1"
					role="group"
					aria-label="The poem being made: {onField_.length
						? `${count(onField_.length, 'tile')}`
						: 'no tiles yet'}"
				>
					{#if !onField_.length}
						<p class="empty small muted">Drag words here, or press one to put it after the last.</p>
					{/if}
					{#each onField_ as tile (tile.id)}
						{const at = $derived(placed[tile.id] ?? { x: 0, y: 0, rot: 0 })}
						<button
							type="button"
							class="poem-tile placed"
							data-id={tile.id}
							data-fragment={tile.fragment || undefined}
							data-lifted={(drag?.moved && drag.tile.id === tile.id) || undefined}
							style:left="{at.x / 10}%"
							style:top="{at.y / 10}%"
							style:--tilt="{at.rot}deg"
							aria-label="{tile.word}. Arrow keys move it; Delete sends it back."
							onpointerdown={(e) => down(e, tile, 'field')}
							onclick={pressed}
							onkeydown={(e) => nudge(e, tile)}
						>
							{tile.word}
						</button>
					{/each}
				</div>
				<p class="reads small" aria-live="polite">
					{#if reads}<span class="muted">Reads:</span> {reads.replaceAll('\n', ' / ')}{/if}
				</p>
			</div>

			<div class="kit">
				<div class="tools">
					<button
						class="btn"
						data-size="small"
						type="button"
						onclick={shuffleHeap}
						disabled={!heap.length}
					>
						Shuffle
					</button>
					{#if got.kind === 'author'}
						<button class="btn" data-size="small" type="button" onclick={newWords}>
							New words
						</button>
					{/if}
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={clearField}
						disabled={!onField_.length}
					>
						Clear the field
					</button>
				</div>
				<ul class="heap" bind:this={heapList} aria-label="Word tiles: {heap.length} left">
					{#each heap as tile (tile.id)}
						<li>
							<button
								type="button"
								class="poem-tile"
								data-id={tile.id}
								data-fragment={tile.fragment || undefined}
								data-lifted={(drag?.moved && drag.tile.id === tile.id) || undefined}
								disabled={full}
								aria-label={tile.fragment ? `${tile.word}, an ending` : undefined}
								onpointerdown={(e) => down(e, tile, 'heap')}
								onclick={(e) => {
									if (pressed()) void putNext(tile, e.currentTarget);
								}}
							>
								{tile.word}
							</button>
						</li>
					{/each}
				</ul>
				{#if full}
					<p class="small muted">A poem can have {POEM_TILES} tiles at most.</p>
				{/if}
			</div>
		</div>

		<form class="hang" onsubmit={hang}>
			<label class="label" for="poem-name">Its name, if it has one</label>
			<div class="row">
				<input
					id="poem-name"
					class="field name-input"
					type="text"
					maxlength={POEM_NAME}
					autocomplete="off"
					bind:value={name}
				/>
				<button class="btn" data-kind="primary" type="submit" disabled={!onField_.length}>
					Hang it on the wall
				</button>
			</div>
		</form>
	{/if}

	{#if drag?.moved}
		<span
			class="poem-tile ghost"
			data-fragment={drag.tile.fragment || undefined}
			style:left="{drag.x}px"
			style:top="{drag.y}px"
			style:--tilt="{placed[drag.tile.id]?.rot ?? tiltOf(drag.tile.id)}deg"
			aria-hidden="true"
		>
			{drag.tile.word}
		</span>
	{/if}
</div>

<style>
	.studio {
		--tile-size: clamp(13px, 1.8cqw, 18px);
		position: relative;
		display: grid;
		gap: 12px;
		container-type: inline-size;
	}

	.source {
		display: grid;
		gap: 8px;
		max-width: 68ch;
		padding: 12px 14px;
		margin: 0;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-left: 4px solid var(--room);
		border-radius: var(--radius-card);
	}

	.said {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: center;
	}

	figcaption img {
		border-radius: 50%;
	}

	figcaption a {
		color: inherit;
		text-underline-offset: 2px;
	}

	.how {
		max-width: 68ch;
	}

	.failed {
		max-width: 60ch;
		color: var(--text-secondary);
	}

	.bench {
		display: grid;
		gap: 12px;
	}

	@container (min-width: 820px) {
		.bench {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
			align-items: start;
		}

		.heap {
			max-height: min(60vh, calc(var(--cell) * 14));
			overflow-y: auto;
		}
	}

	.board {
		display: grid;
		gap: 6px;
	}

	.plot {
		position: relative;
		aspect-ratio: 4 / 3;
		outline-offset: 2px;
	}

	.empty {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 24px;
		margin: 0;
		text-align: center;
		pointer-events: none;
	}

	.reads {
		min-height: 1.5em;
		overflow-wrap: anywhere;
	}

	.poem-tile {
		font-size: var(--tile-size);
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
	}

	.poem-tile:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.poem-tile:focus-visible {
		outline: 2px solid var(--room);
		outline-offset: 2px;
	}

	.placed {
		position: absolute;
		touch-action: none;
		transform: translate(-50%, -50%) rotate(var(--tilt));
	}

	[data-lifted] {
		visibility: hidden;
	}

	.ghost {
		position: absolute;
		z-index: 20;
		pointer-events: none;
		cursor: grabbing;
		transform: translate(-50%, -50%) rotate(var(--tilt)) scale(1.06);
		box-shadow: 0 0.35em 0.8em color-mix(in srgb, var(--text-primary) 22%, transparent);
	}

	.kit {
		display: grid;
		gap: 8px;
		align-content: start;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.heap {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 5px;
		padding: 2px;
		margin: 0;
		list-style: none;
	}

	.heap .poem-tile {
		touch-action: pan-y;
	}

	.hang {
		display: grid;
		gap: 4px;
		max-width: calc(var(--cell) * 18);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.row .name-input {
		flex: 1 1 14em;
		min-width: 0;
	}
</style>
