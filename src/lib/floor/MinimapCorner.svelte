<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { corner } from './corner.svelte.ts';
	import Minimap from './Minimap.svelte';
	import { pathOf, seek } from './seek.svelte.ts';

	/**
	 * The minimap in the bottom corner of the window, for a member, on every
	 * page but Home and About. Home is the map already, with who is around in
	 * the same corner (Around.svelte); the About page has the whole window,
	 * and its timeline's tools are in that corner.
	 *
	 * Folded, it is a button like Home's who-is-around: how many are around.
	 * Open, it is the map, and under it everyone else who is around as a
	 * disc: pressing one goes to where they are, and pointing at one points
	 * them out on the map. Whether it is open, folded or off is kept in this
	 * browser (corner.svelte.ts), and the Settings page and the overview can
	 * turn it off and on again.
	 *
	 * On a phone the corners are the dock's and the room's, so there it is
	 * not drawn at all, and the map is in the overview instead.
	 */

	/** Pages with the whole window and tools of their own in the corner. */
	const OWN_CORNER = new Set(['/', '/about']);

	const uid = $props.id();
	const people = $derived(presence.people);
	const others = $derived(people.filter((p) => !p.you));
	const shown = $derived(
		!display.phone &&
			corner.mode !== 'off' &&
			access().kind === 'member' &&
			!OWN_CORNER.has(page.route.id ?? '')
	);
	/** Whoever a disc under the map is pointing out on it. */
	let lit = $state<string | null>(null);

	const whereIs = (place: string) => {
		const room = roomById(place);
		return room ? `in ${room.name}` : 'between rooms, on Home';
	};
</script>

{#if shown}
	<div class="corner">
		{#if corner.mode === 'open'}
			<section id="{uid}-map" class="card" aria-labelledby="{uid}-title" in:rise={{ y: 8 }}>
				<header class="head">
					<i class="live" aria-hidden="true"></i>
					<h2 id="{uid}-title" class="title"><Roll value={people.length} /> around</h2>
					<button
						class="btn fold"
						data-kind="quiet"
						data-size="small"
						type="button"
						title="Fold the map"
						aria-expanded="true"
						aria-controls="{uid}-map"
						onclick={() => corner.set('folded')}
					>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
						</svg>
						<span class="sr-only">Fold the map</span>
					</button>
				</header>

				<Minimap {people} here={presence.place} {lit} />

				{#if others.length}
					<ul class="faces" aria-label="Go to where someone is">
						{#each others as person (person.key)}
							<li>
								<a
									class="face"
									href={resolve(pathOf(person.place))}
									aria-label="Go to {nameOf(person)}, {whereIs(person.place)}"
									onclick={() => seek.find(person.did)}
									onpointerenter={() => (lit = person.key)}
									onpointerleave={() => (lit = null)}
									onfocus={() => (lit = person.key)}
									onblur={() => (lit = null)}
								>
									<Disc {person} size={26} />
								</a>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="alone small muted">Nobody else is around right now.</p>
				{/if}
			</section>
		{:else}
			<button
				class="btn open"
				data-size="small"
				type="button"
				aria-expanded="false"
				onclick={() => corner.set('open')}
			>
				<i class="live" aria-hidden="true"></i>
				<span><Roll value={people.length} /> around</span>
				<span class="sr-only">. Show the map of who is where</span>
				<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="m4 9.5 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
		{/if}
	</div>
{/if}

<style>
	/*
	 * Over the page, in the corner the room's paper leaves: clear of the
	 * little player when it is out (--dock-space is its height in a wide
	 * window), and under the site's own tools and anything they open.
	 */
	.corner {
		position: fixed;
		right: var(--tool-edge);
		bottom: calc(var(--tool-edge) + var(--dock-space));
		z-index: 18;
		display: grid;
		justify-items: end;
	}

	/* From one page to the next it stays where it is, as the site's tools do (src/motion.css). */
	:global(html[data-travel]) .corner {
		view-transition-name: minimap-corner;
	}

	.live {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	/* ─── Folded: Home's who-is-around, in the same corner ─── */

	.open {
		gap: 7px;
		min-height: 34px;
		box-shadow: var(--shadow-tool);
	}

	.chevron {
		margin: 0 -2px;
		color: var(--text-tertiary);
	}

	/* ─── Open ─── */

	.card {
		display: grid;
		gap: 8px;
		width: 264px;
		padding: 8px 12px 12px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-right: -6px;
	}

	/* Set as the small headings over a list are (h3 in src/app.css). */
	.title {
		flex: 1;
		font-family: var(--font-mono);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.9rem * var(--mono-scale));
		font-weight: 600;
		letter-spacing: 0;
		color: var(--text-secondary);
	}

	.fold {
		width: 30px;
		min-height: 28px;
		padding: 0;
		color: var(--text-tertiary);
	}

	/* Everyone else, as discs that wrap: a few rows at most, then they scroll. */
	.faces {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		max-height: calc(3 * 34px);
		margin: 0 -2px;
		padding: 2px;
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
	}

	.face {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		text-decoration: none;
		border-radius: 50%;
		transition: transform var(--motion-quick) var(--ease-soft);
	}

	.face:hover,
	.face:focus-visible {
		transform: scale(1.1);
	}

	.face:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	.alone {
		margin: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		.face:hover,
		.face:focus-visible {
			transform: none;
		}
	}
</style>
