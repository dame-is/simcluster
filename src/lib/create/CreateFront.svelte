<script lang="ts">
	import { resolve } from '$app/paths';
	import { doorBuilding, isAdmin } from '#lib/atproto/access.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { boardFacts, shelfFact } from '#lib/data/facts.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { subColor, subOn, subroomsOf, UNDER_CONSTRUCTION, type Subroom } from '#lib/rooms.ts';
	import Wip from '#lib/ui/Wip.svelte';
	import { SHELF_KEY, shelfFrom } from './shelf.ts';

	/**
	 * The Create room's front: a door to each thing there is to make with,
	 * the Whiteboard and Music, with a line or two on what is behind it. The
	 * Whiteboard's lines come from the rooms, once they have been read; Music's
	 * from the group's shelf, which is in the rooms too, and from the tapes
	 * this browser keeps (./shelf.ts). A door to something
	 * still being built says so, and to a member who isn't an admin it says
	 * that it isn't open yet.
	 *
	 * The doors are drawn as Landmarks draws its own
	 * (src/lib/landmarks/LandmarksFront.svelte).
	 */

	/** How many tapes this browser keeps, or null where it can't be read. */
	let tapes = $state<number | null>(null);
	$effect(() => {
		try {
			tapes = shelfFrom(localStorage.getItem(SHELF_KEY), Date.now()).tapes.length;
		} catch {
			tapes = null;
		}
	});

	/** Whether the rooms have been read, so that what is in them can be counted. */
	const read = $derived(store.settled || !!store.shared?.ready);

	function linesOf(door: Subroom): string[] {
		if (door.id === 'music') {
			const shelf = read ? [shelfFact(store.db)] : [];
			if (tapes === null) return shelf;
			return [
				...shelf,
				tapes ? `${count(tapes, 'tape')} of yours in this browser` : 'No tapes of yours yet'
			];
		}
		if (door.id === 'board') return read ? boardFacts(store.db, clock.now) : [];
		return [];
	}
</script>

<p class="lede">
	Two things to make with, and one chat for both. Until 24 December 2026 the Whiteboard was this
	whole room: what is on it is still on it, and what was said in its chat is in Create’s.
</p>

<ul class="doors">
	{#each subroomsOf('whiteboard') as door (door.id)}
		{const unfinished = $derived(UNDER_CONSTRUCTION.has(door.id))}
		{const shut = $derived(doorBuilding(door))}
		{const lines = $derived(shut ? [] : linesOf(door))}
		<li>
			<article class="door" style:--sub={subColor(door)} style:--on-sub={subOn(door)}>
				<a class="lintel" href={resolve(door.path)}>
					<span class="display name">{door.name}</span>
					<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" />
					</svg>
				</a>
				<div class="inside">
					<p>{door.blurb}</p>
					{#if unfinished}
						<p class="building">
							<span class="badge mono"><Wip size={12} /> Under construction</span>
							<span class="small muted">
								{#if shut}
									It isn’t open yet. Only admins can go in, to try it.
								{:else if isAdmin()}
									Only admins can go in for now.
								{:else}
									It isn’t open to members yet.
								{/if}
							</span>
						</p>
					{/if}
					{#if lines.length}
						<ul class="facts small">
							{#each lines as line (line)}<li>{line}</li>{/each}
						</ul>
					{/if}
				</div>
			</article>
		</li>
	{/each}
</ul>

<style>
	.lede {
		max-width: 64ch;
		font-size: 1.08rem;
	}

	.doors {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 8), 1fr));
		gap: var(--cell) calc(var(--cell) / 2);
		margin-top: var(--cell);
	}

	.door {
		display: grid;
		grid-template-rows: auto 1fr;
		height: 100%;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.lintel {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: calc(var(--cell) * 2);
		padding: 0 18px;
		color: var(--on-sub);
		text-decoration: none;
		background: var(--sub);
	}

	.lintel:hover .name {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.name {
		font-size: 1.5rem;
	}

	.inside {
		display: grid;
		align-content: start;
		gap: 12px;
		padding: 16px 18px 18px;
	}

	.building {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: center;
	}

	/* The badge a room still being built wears (src/lib/ui/RoomShell.svelte), in the door's ink. */
	.badge {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		padding: 4px 9px;
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 600;
		color: color-mix(in srgb, var(--sub) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--sub) 12%, var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--sub) 45%, var(--bg-elevated));
		border-radius: var(--radius-pill);
	}

	.facts {
		display: grid;
		gap: 2px;
		color: var(--text-secondary);
	}
</style>
