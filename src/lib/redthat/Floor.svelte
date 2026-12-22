<script lang="ts" module>
	import { floorPlan, floorShape, WIDE, type Span } from './layout.ts';

	export { bones };

	const area = (span: Span) => `grid-column: span ${span.w}; grid-row: span ${span.h};`;

	/** The tiles that stand in for posts not yet read, on a sheet `across` cells wide: a few, as a short list would be. */
	const standins = (across: number, phone: boolean) =>
		floorPlan(phone ? 4 : 6, floorShape(across, phone).cols).tiles;

	/** How many lines of its title a tile has room for: three in the first and the tall ones, two in the short. */
	const linesIn = (span: Span) => (span.tier === 'lead' || span.h >= 4 ? 3 : 2);
</script>

<script lang="ts">
	import { goto } from '$app/navigation';
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import { hostOf } from '#lib/data/text.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import { CELL } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, moved } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import type { Comment, Direction, Post } from './community.ts';
	import {
		DEEP,
		hasWayIn,
		sheetCells,
		signedWith,
		TALKERS,
		talkersOf,
		tileSays,
		tintOf
	} from './layout.ts';
	import Picked from './Picked.svelte';
	import { redthatUi as ui } from './ui.svelte.ts';
	import Votes from './Votes.svelte';

	/**
	 * The redth.at room's posts as a floor, drawn on the paper's cells the
	 * way Home draws its rooms (src/lib/floor/RoomTile.svelte): a tile to a
	 * post, in the order the list is in, the first the largest (./layout.ts).
	 *
	 * A tile is signed at its foot with the disc of whoever posted it, and
	 * their handle where there is room. The discs of whoever is talking in the
	 * post are smaller, and follow its count of comments, so the two are not
	 * taken for each other. The arrows to vote with are at the other end of
	 * the foot (./Votes.svelte), on every tile, so a post is voted on without
	 * opening it. Only the narrowest tile goes unsigned, since the arrows take
	 * its whole foot.
	 *
	 * In a wide window a press picks a tile, and the picked post's card
	 * stands beside the floor (./Picked.svelte) for a closer look. A second
	 * press opens the post, and so does the way in, a link of its own after
	 * the arrows on a tile with room for it. Where there is no room for the
	 * card, as on a phone, a tile is a link and one press opens the post.
	 *
	 * A post from someone hidden from the member is a stub: what it is, and no
	 * title, author or votes.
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
</script>

{#snippet words(post: Post, span: Span)}
	{const why = $derived(hidden.veilOf(post))}
	{const talkers = $derived(talkersOf(comments.get(post.id)))}
	<span class="title display" data-veiled={why || undefined}>
		{why ? sayVeiled(why, 'post') : post.title}
	</span>
	{#if !why}<span class="sr-only">Posted by {handleName(post.by.id)}.</span>{/if}
	<span class="status">
		<span class="says mono">{tileSays(post, span.w, !!why)}</span>
		{#if talkers.length}
			<!-- As many as the line has room for: one that doesn't fit goes to a line below, out of sight. -->
			<span class="talk" aria-hidden="true">
				{#each talkers.slice(0, TALKERS) as who (who.id)}<Disc author={who} size={18} />{/each}
				{#if talkers.length > TALKERS}
					<span class="more">+{talkers.length - TALKERS}</span>
				{/if}
			</span>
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
			{const why = $derived(hidden.veilOf(post))}
			{const wayIn = $derived(shape.beside && (!!why || hasWayIn(span.w)))}
			{const signed = $derived(why ? 'none' : signedWith(span.w, wayIn))}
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
				{:else}
					<a class="face" href={linkTo(post.id)}>{@render words(post, span)}</a>
				{/if}
				<!-- Along the foot: who posted it, the arrows to vote with, and the way in where it has one. -->
				<span class="foot">
					{#if signed !== 'none'}
						<span class="by" aria-hidden="true">
							<Disc author={post.by} size={22} />
							{#if signed === 'handle'}
								<span class="handle mono">{handleName(post.by.id)}</span>
							{/if}
						</span>
					{/if}
					{#if !why}
						<span class="vote">
							<Votes tally={post.tally} what="“{post.title}”" vote={vote(post)} row boxed />
						</span>
					{/if}
					{#if wayIn}
						<a class="enter" href={linkTo(post.id)}>
							{@render arrow()}
							<span class="sr-only">Open “{why ? 'a hidden post' : post.title}”</span>
						</a>
					{:else if why}
						<span class="enter" aria-hidden="true">{@render arrow()}</span>
					{/if}
				</span>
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
		A post’s size is its place in the order, and its tint how hot it is. The disc at its foot is
		whoever posted it, and the discs by its comments are who is talking in it.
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

	/* The whole tile is pressed; what it says keeps clear of its author and the arrows along its foot. */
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

	/* Three rows tall: its lines are set close, so two of them and the line under them stand clear of the foot. */
	.tile[data-tier='second'] .title {
		font-size: 19px;
		line-height: 1.1;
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

	/* The line under the title: what the tile says, and then whoever is talking, across the tile's width. */
	.status {
		display: flex;
		flex: none;
		align-items: center;
		align-self: stretch;
		gap: 6px;
		min-width: 0;
	}

	.says {
		flex: 0 1 auto;
		min-width: 0;
		font-size: calc(14px * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/*
	 * Whoever is talking, in what is left of the line. It is one disc tall and
	 * wraps, so a disc the line has no room for goes to a line below and is out
	 * of sight, and none is cut in half. The first thing on the line has no
	 * width, so that the first disc wraps too when it doesn't fit.
	 */
	.talk {
		display: flex;
		flex: 1 1 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 18px 3px;
		min-width: 0;
		height: 18px;
		overflow: hidden;
	}

	.talk::before {
		width: 0;
		height: 18px;
		margin-right: -3px;
		content: '';
	}

	/* On the deepest tints the small words are in the darkest ink, so they read as well as on the palest. */
	.tile[data-deep] .says,
	.tile[data-deep] .handle,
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

	.more {
		margin-left: 2px;
		font-size: 12px;
		font-weight: 700;
		line-height: 18px;
		color: var(--text-secondary);
	}

	/*
	 * The tile's foot: whoever posted it at one end, and at the other the
	 * arrows to vote with, and the way in where it has one. It lies over the
	 * tile's link or button and lets a press through to it, but for the arrows
	 * and the way in.
	 */
	.foot {
		position: absolute;
		inset: auto 6px 5px 12px;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		pointer-events: none;
	}

	/*
	 * Who posted it, in what the arrows and the way in leave of the foot: their
	 * disc, and their handle where the tile has room, cut short if it is long.
	 * Like the talkers' line it is one disc tall and wraps, so where a long
	 * score leaves no room for the disc, it is out of sight and not under the
	 * arrows.
	 */
	.by {
		display: flex;
		flex: 1 1 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 22px 6px;
		min-width: 0;
		height: 22px;
		overflow: hidden;
	}

	.by::before {
		width: 0;
		height: 22px;
		margin-right: -6px;
		content: '';
	}

	.handle {
		flex: 1 1 0;
		min-width: 0;
		font-size: calc(13px * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.enter {
		display: grid;
		flex: none;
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

	/* The way in is a link of its own where a press on the tile only picks it. */
	a.enter {
		pointer-events: auto;
	}

	/*
	 * The arrows to vote with. Their box lies over the tile's link or button,
	 * so a press that lands between the arrows neither opens the post nor
	 * picks it.
	 */
	.vote {
		display: flex;
		flex: none;
		pointer-events: auto;
	}

	@media (hover: hover) {
		a.enter:hover,
		.tile:has(a.face:hover) .enter {
			color: var(--on-room);
			background: var(--room);
		}
	}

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
