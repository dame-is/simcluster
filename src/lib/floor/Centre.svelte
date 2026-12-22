<script lang="ts">
	import { navigating } from '$app/state';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { CELL, type Cells } from '#lib/rooms.ts';
	import { SITE_KIND, SITE_TITLE } from '#lib/site.ts';
	import { busy } from '#lib/ui/busy.svelte.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import { overview } from '#lib/ui/overview.svelte.ts';

	/**
	 * The square in the middle of the rooms: the site's mark, drawn large,
	 * with the site's name under it, written as its address (SITE_TITLE in
	 * src/lib/site.ts). It is a tile on the same grid as the
	 * rooms and moves with them. Pressing it opens the overview
	 * (src/lib/ui/Overview.svelte), as the small mark beside the way-finding
	 * does on every other page.
	 *
	 * The mark here is the one that waits while a page is on its way: on Home
	 * there is no other.
	 *
	 * Under the name is a line that says what the site is, set as a room's
	 * line under its name is: a room says who is in it or who may go in, and
	 * the site says it is a third space (SITE_KIND). Until 22 December 2026
	 * the line said the site was a work in progress, which Home's note to a
	 * visitor still says (src/lib/floor/Inspector.svelte).
	 *
	 * In a window that shows only part of the floor it can be the thing the
	 * window is facing (`facing`), as a room can, and then it stands forward
	 * as a room does.
	 */
	let { cells, facing = false }: { cells: Cells; facing?: boolean } = $props();
</script>

<button
	class="centre"
	type="button"
	aria-haspopup="dialog"
	title={keys.titleOf('Search and overview', 'overview')}
	aria-keyshortcuts={keys.ariaFor('overview')}
	data-facing={facing || undefined}
	style:left="{cells.x * CELL}px"
	style:top="{cells.y * CELL}px"
	style:width="{cells.w * CELL}px"
	style:height="{cells.h * CELL}px"
	onclick={() => overview.show()}
>
	<!-- Its name is under it, so its accounts arrive from every side but that one. -->
	<Logo detail={1.2} away={Math.PI / 2} waiting={busy.any || navigating.to !== null} />
	<span class="name display">{SITE_TITLE}</span>
	<!-- Said in the button's name below, so it is not read twice. -->
	<span class="status mono" aria-hidden="true">{SITE_KIND}</span>
	<span class="sr-only">, {SITE_KIND.toLowerCase()}: search and overview</span>
</button>

<style>
	.centre {
		position: absolute;
		container-type: size;
		display: grid;
		align-content: center;
		justify-items: center;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-card);
		cursor: pointer;
		--logo-size: 54cqw;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-panel) var(--ease-soft),
			opacity var(--motion-panel) var(--ease-soft);
	}

	.centre[data-facing] {
		border-color: var(--text-primary);
		box-shadow: var(--shadow-pop);
	}

	@media (hover: hover) {
		.centre:hover {
			background: var(--bg-secondary);
		}
	}

	.centre:focus-visible {
		outline-offset: 4px;
	}

	/*
	 * Everything inside the tile is sized as a share of the tile, so the mark
	 * and its name keep their proportions whatever size the square is. Those
	 * lengths have to be set on what is inside it: on the
	 * tile itself they would be measured against the window, which is how the
	 * name once stood 45px under the mark instead of 7.
	 *
	 * The space is small because the mark narrows to a point at its foot, and
	 * the name's line has room of its own above its letters. With it the two
	 * read as one thing, standing in the middle of the square.
	 */
	.name {
		margin-top: 3cqh;
		font-size: clamp(15px, 11cqw, 28px);
		line-height: 1;
	}

	/* The site's line, as a room's is (RoomTile.svelte): the floor sets --status-size, so it is read where the floor is drawn small. */
	.status {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin-top: 3cqh;
		font-size: calc(var(--status-size, 14px) * var(--mono-scale));
		font-weight: 500;
		line-height: 1.2;
		color: var(--text-secondary);
	}
</style>
