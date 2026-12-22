<script lang="ts" module>
	import { floorPlan, floorShape, WIDE, type Span } from './layout.ts';

	export { bones };

	/** A tile's room on the floor, as the grid is told it. */
	const area = (span: Span) => `grid-column: span ${span.w}; grid-row: span ${span.h};`;

	/** The tiles that stand in for posts not yet read, on a sheet `across` cells wide: a few, as a short list would be. */
	const standins = (across: number, phone: boolean) =>
		floorPlan(phone ? 4 : 6, floorShape(across, phone).cols).tiles;

	/** How many lines of its title a tile has room for: three in the first and the tall ones, two in the short. */
	const linesIn = (span: Span) => (span.tier === 'lead' || span.h >= 4 ? 3 : 2);
</script>

<script lang="ts">
	import { goto } from '$app/navigation';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import { count, hostOf } from '#lib/data/text.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import { CELL } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, moved } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import type { Comment, Direction, Post } from './community.ts';
	import { DEEP, discsFor, sheetCells, talkersOf, tintOf } from './layout.ts';
	import Picked from './Picked.svelte';
	import { redthatUi as ui } from './ui.svelte.ts';

	/**
	 * The redth.at room's posts as a floor, drawn on the paper's cells the
	 * way Home draws its rooms (src/lib/floor/RoomTile.svelte): a tile to a
	 * post, in the order the list is in, the first the largest (./layout.ts).
	 * A tile has the post's title, its points and comments, the discs of
	 * whoever is talking in it, and is tinted by how hot the post is.
	 *
	 * In a wide window a press picks a tile, and the picked post's card
	 * stands beside the floor with its votes, the start of what it says and
	 * its best-liked answer (./Picked.svelte). A second press, or the arrow in
	 * a tile's corner, opens the post. The floor ends in a dashed plot that
	 * posts something. Where there is no room for the card, as on a phone,
	 * a tile is a link and one press opens the post; the dock has the button
	 * that posts.
	 *
	 * A post from someone hidden from the member is a stub here as in the
	 * list it replaced: what it is, and no title or votes.
	 */
	let {
		posts,
		comments,
		heat,
		linkTo,
		vote,
		onpost
	}: {
		/** The posts to lay out, in the order picked. */
		posts: Post[];
		/** Each post's comments, by the post's id. */
		comments: ReadonlyMap<string, Comment[]>;
		/** Each post's place among the hottest, by its id (`heatOf` in ./layout.ts). */
		heat: ReadonlyMap<string, number>;
		linkTo: (id: string) => string;
		vote: (post: Post) => (direction: Direction | null) => Promise<boolean>;
		/** Open the form that posts something. */
		onpost: () => void;
	} = $props();

	/** How wide the sheet is, once it has been measured. Until then it is worked out from the window. */
	let width = $state(0);
	const cells = $derived(
		width
			? Math.round(width / CELL)
			: sheetCells(
					typeof document === 'undefined' ? 1200 : document.documentElement.clientWidth,
					display.phone
				)
	);
	const shape = $derived(floorShape(cells, display.phone));
	const plan = $derived(floorPlan(posts.length, shape.cols, !display.phone));

	// The picked post, or the first when none is picked or the one that was has gone from the list.
	const picked = $derived(posts.find((post) => post.id === ui.picked) ?? posts[0] ?? null);
	const place = $derived(picked ? posts.indexOf(picked) + 1 : 0);

	function press(post: Post) {
		if (picked?.id === post.id && ui.picked === post.id) void goto(linkTo(post.id));
		else ui.picked = post.id;
	}

	const siteOf = (post: Post) =>
		post.embed?.kind === 'link' || post.embed?.kind === 'article' ? hostOf(post.embed.uri) : null;
	const picturesIn = (post: Post) => (post.embed?.kind === 'images' ? post.embed.images.length : 0);
</script>

<!-- What a tile says: the title, then the points and comments, and on the first tile the start of the post. -->
{#snippet words(post: Post, span: Span)}
	{const why = $derived(hidden.veilOf(post))}
	{const shots = $derived(why ? 0 : picturesIn(post))}
	<span class="title display" data-veiled={why || undefined}>
		{why ? sayVeiled(why, 'post') : post.title}
	</span>
	<span class="status mono">
		{#if why}
			{count(post.comments, 'comment')}
		{:else if span.w < 5}
			{count(post.tally.score, 'point')}
		{:else}
			{count(post.tally.score, 'point')} · {count(
				post.comments,
				'comment'
			)}{#if shots && span.w > 7}
				· {count(shots, 'picture')}{/if}
		{/if}
	</span>
	{#if !why && span.tier === 'lead' && shape.cols >= WIDE}
		{const gist = $derived(post.text ? snippet(post.text, 200) : siteOf(post))}
		{#if gist}<span class="gist">{gist}</span>{/if}
	{/if}
{/snippet}

{#snippet arrow()}
	<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
{/snippet}

<!-- What stands in for the floor until the posts are read: tiles of the same shapes, with nothing in them yet. -->
{#snippet bones(across: number, phone: boolean)}
	<div
		class="wrap"
		data-beside={floorShape(across, phone).beside ? '' : undefined}
		data-narrow={floorShape(across, phone).cols < WIDE ? '' : undefined}
		style:--cols={floorShape(across, phone).cols}
	>
		<div class="floor" aria-hidden="true">
			{#each standins(across, phone) as span, i (i)}
				<div class="tile bare" data-tier={span.tier} style={area(span)}>
					<span class="face">
						<i class="bone" style:--bone-w="{[82, 64, 74, 58, 70, 62][i % 6]}%"></i>
						{#if span.tier === 'lead'}<i class="bone" style:--bone-w="56%"></i>{/if}
						<i class="bone" style:--bone-w="7em"></i>
					</span>
				</div>
			{/each}
		</div>
		{#if floorShape(across, phone).beside}
			<div class="card beside-bones" aria-hidden="true">
				<i class="bone" style:--bone-w="5em"></i>
				<i class="bone" data-shape="block" style:--bone-h="56px"></i>
				<i class="bone" style:--bone-w="92%"></i>
				<i class="bone" style:--bone-w="70%"></i>
				<i class="bone" data-shape="block" style:--bone-w="9em" style:--bone-h="32px"></i>
			</div>
		{/if}
	</div>
{/snippet}

<div
	class="wrap"
	data-beside={shape.beside ? '' : undefined}
	data-narrow={shape.cols < WIDE ? '' : undefined}
	style:--cols={shape.cols}
	bind:clientWidth={width}
>
	<ul class="floor" aria-label="Posts, the first in the order largest">
		{#each posts as post, i (post.id)}
			{const span = $derived(plan.tiles[i] ?? { w: 1, h: 1, tier: 'rest' as const })}
			{const talkers = $derived(talkersOf(comments.get(post.id)))}
			{const room = $derived(discsFor(span.w))}
			{const shown = $derived(talkers.length > room ? talkers.slice(0, room - 1) : talkers)}
			{const on = $derived(shape.beside && picked?.id === post.id)}
			<li
				class="tile"
				data-tier={span.tier}
				data-picked={on ? '' : undefined}
				data-deep={(heat.get(post.id) ?? DEEP) < DEEP ? '' : undefined}
				style="{area(span)} --tint: {tintOf(heat.get(post.id))}; --lines: {linesIn(span)};"
				animate:moved={{ i }}
				in:fresh={{ parted: true }}
			>
				{#if shape.beside}
					<button class="face" type="button" aria-pressed={on} onclick={() => press(post)}>
						{@render words(post, span)}
						<span class="sr-only">
							{on && ui.picked === post.id ? 'Press again to open it.' : 'Press for a closer look.'}
						</span>
					</button>
					<a class="enter" href={linkTo(post.id)}>
						{@render arrow()}
						<span class="sr-only">Open “{hidden.veilOf(post) ? 'a hidden post' : post.title}”</span>
					</a>
				{:else}
					<a class="face" href={linkTo(post.id)}>{@render words(post, span)}</a>
					<span class="enter" aria-hidden="true">{@render arrow()}</span>
				{/if}
				{#if shown.length}
					<span class="who" aria-hidden="true">
						{#each shown as who (who.id)}<Disc author={who} size={22} />{/each}
						{#if shown.length < talkers.length}
							<span class="more">+{talkers.length - shown.length}</span>
						{/if}
					</span>
				{/if}
			</li>
		{/each}
		{#if plan.plot}
			<li class="plot" style={area(plan.plot)}>
				<button type="button" onclick={onpost}>
					<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.6" />
					</svg>
					<span>Post something</span>
				</button>
			</li>
		{/if}
	</ul>

	{#if shape.beside && picked}
		<Picked
			post={picked}
			{place}
			comments={comments.get(picked.id)}
			href={linkTo(picked.id)}
			vote={vote(picked)}
		/>
	{/if}
</div>

{#if posts.length}
	<p class="legend small muted">
		A post’s size is its place in the order, its tint how hot it is, and the discs who is talking in
		it.
	</p>
{/if}

<style>
	/* The floor, and beside it in a wide window the picked post's card: both a whole number of cells. */
	.wrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	.wrap[data-beside] {
		grid-template-columns: calc(var(--cell) * var(--cols)) minmax(0, 1fr);
		gap: var(--cell);
	}

	/*
	 * A cell to a column and to a row. A tile stands 4px in from the lines
	 * round it, so the lines run down the middle of the gaps between tiles,
	 * and the floor reaches 4px past the sheet's edges to bring the outer
	 * tiles' edges back onto them.
	 */
	.floor {
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		grid-auto-rows: var(--cell);
		grid-auto-flow: dense;
		margin: -4px;
	}

	.tile {
		position: relative;
		margin: 4px;
		--fill: color-mix(
			in srgb,
			var(--room) calc(var(--tile-mix) * var(--tint, 0.45)),
			var(--bg-elevated)
		);
		background: var(--fill);
		border: 1.5px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-card);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-panel) var(--ease-soft);
	}

	@media (hover: hover) {
		.tile:not(.bare):hover {
			background: color-mix(in srgb, var(--room) 8%, var(--fill));
		}
	}

	.tile[data-picked] {
		background: color-mix(in srgb, var(--room) 8%, var(--fill));
		outline: 2.5px solid var(--text-primary);
		outline-offset: 3px;
	}

	/* The whole tile is pressed; what it says keeps clear of the discs and the way in along its foot. */
	.face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		padding: 10px 12px 40px;
		overflow: hidden;
		font: inherit;
		color: inherit;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: inherit;
	}

	.face:focus-visible {
		outline-offset: 4px;
	}

	/* As many lines as the tile has room for (--lines, which the tile sets), and the rest cut short. */
	.title {
		display: -webkit-box;
		flex: none;
		font-size: 15px;
		line-height: 1.2;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: var(--lines, 2);
		line-clamp: var(--lines, 2);
	}

	.title[data-veiled] {
		font-family: var(--font-sans);
		font-size: 0.86rem;
		font-weight: 400;
		letter-spacing: normal;
		color: var(--text-secondary);
	}

	.tile[data-tier='lead'] .title {
		font-size: 26px;
		line-height: 1.1;
	}

	.tile[data-tier='second'] .title {
		font-size: 19px;
		line-height: 1.16;
	}

	.tile[data-tier='third'] .title {
		font-size: 17px;
	}

	/* A floor too narrow for a row of three: the first two tiles have its whole width, and smaller titles. */
	.wrap[data-narrow] .tile[data-tier='lead'] .title {
		font-size: 22px;
		line-height: 1.14;
	}

	.wrap[data-narrow] .tile[data-tier='second'] .title {
		font-size: 18px;
	}

	.status {
		flex: none;
		max-width: 100%;
		font-size: calc(14px * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* On the deepest tints the small words are in the darkest ink, so they read as well as on the palest. */
	.tile[data-deep] .status,
	.tile[data-deep] .gist {
		color: var(--text-primary);
	}

	.gist {
		display: -webkit-box;
		margin-top: 4px;
		font-size: 0.9rem;
		line-height: 1.4;
		color: var(--text-secondary);
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.who {
		position: absolute;
		left: 12px;
		bottom: 9px;
		display: flex;
		align-items: center;
		gap: 4px;
		pointer-events: none;
	}

	.more {
		margin-left: 2px;
		font-size: 12px;
		font-weight: 700;
		color: var(--text-secondary);
	}

	.enter {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		color: var(--bg-primary);
		background: var(--text-primary);
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	/* Where the tile itself is the link, the arrow is only a sign of it, and a press on it goes to the tile. */
	span.enter {
		pointer-events: none;
	}

	@media (hover: hover) {
		a.enter:hover,
		.tile:has(a.face:hover) .enter {
			color: var(--on-room);
			background: var(--room);
		}
	}

	/* The plot at the end of the floor: ground nobody has built on yet. */
	.plot {
		display: grid;
		margin: 4px;
	}

	.plot button {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 6px;
		padding: 8px;
		font: inherit;
		font-size: 0.86rem;
		font-weight: 600;
		line-height: 1.2;
		color: var(--text-secondary);
		text-align: center;
		cursor: pointer;
		background: transparent;
		border: 1.5px dashed color-mix(in srgb, var(--room) 55%, var(--tile-edge-base));
		border-radius: var(--radius-card);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.plot button:hover {
			color: var(--text-primary);
			background: color-mix(in srgb, var(--room) 8%, var(--bg-elevated));
			border-color: var(--room);
		}
	}

	.legend {
		margin: 12px 0 0;
	}

	/* Not yet read: the tiles' shapes, in the palest tint, with bones for the title and the line under it. */
	.bare .face {
		gap: 8px;
		cursor: default;
	}

	.beside-bones {
		display: grid;
		gap: 12px;
		padding: 18px;
	}
</style>
