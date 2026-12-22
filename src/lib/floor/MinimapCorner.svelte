<script lang="ts">
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { news } from '#lib/news/news.svelte.ts';
	import { shownCount } from '#lib/news/news.ts';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import { pop, rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import ActiveLine from './ActiveLine.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import { corner } from './corner.svelte.ts';
	import Faces from './Faces.svelte';
	import Minimap from './Minimap.svelte';

	/**
	 * The minimap in the bottom corner of the window, for a member, on every
	 * page but Home and About. Home is the map already, with who is around in
	 * the same corner (Around.svelte); the About page has the whole window,
	 * and its timeline's tools are in that corner.
	 *
	 * Folded, it is a button like Home's who-is-around: how many are around,
	 * and under that how many in the cluster are active on Bluesky now, with
	 * that count over the past day as a small line (ActiveLine.svelte).
	 * Open, it is the map, and under it everyone else who is around as a
	 * disc: pressing one goes to where they are, and pointing at one points
	 * them out on the map. At its foot, the same count as a tile, and the way
	 * to the Map (ActiveNow.svelte). Either way the count is read while the
	 * corner is drawn. Whether it is open, folded or off is kept in this
	 * browser (corner.svelte.ts), and Appearance, under Settings, and the
	 * overview can turn it off and on again.
	 *
	 * On a phone the corners are the dock's and the room's, so there it is
	 * not drawn at all. The map is at the head of the list of places that
	 * the dock opens instead (src/lib/ui/Header.svelte), and on Home in the
	 * list of who is around (Around.svelte).
	 *
	 * Until it is known who is around, it says it is still looking, as
	 * Home's does, and does not say that nobody else is.
	 *
	 * Folded, it also says how many new things the other rooms hold since the
	 * member last looked (src/lib/news), and open, the map shows which.
	 *
	 * While the chat over a room is open it stands in this corner
	 * (src/lib/talk/ChannelPanel.svelte), and the minimap steps aside until
	 * it is put away.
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
			!OWN_CORNER.has(page.route.id ?? '') &&
			!talk.openOver(page.url.pathname)
	);
	/** Whoever a disc under the map is pointing out on it. */
	let lit = $state<string | null>(null);
	/** How many new things the rooms hold, but for the one this tab is in, which is being looked at. */
	const fresh = $derived(
		Object.entries(news.byRoom).reduce(
			(sum, [room, count]) => (room === presence.place ? sum : sum + (count ?? 0)),
			0
		)
	);
</script>

{#if shown}
	<div class="corner">
		{#if corner.mode === 'open'}
			<section id="{uid}-map" class="card" aria-labelledby="{uid}-title" in:rise={{ y: 8 }}>
				<header class="head">
					<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
					<h2 id="{uid}-title" class="title">
						{#if presence.known}<Roll value={people.length} /> around{:else}Looking around…{/if}
					</h2>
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
					<Faces people={others} bind:lit />
				{:else if presence.known}
					<p class="alone small muted">Nobody else is around right now.</p>
				{:else}
					<p class="alone small muted">Looking for who else is around…</p>
				{/if}

				<div class="cluster"><ActiveNow /></div>
			</section>
		{:else}
			<button
				class="btn open"
				data-size="small"
				type="button"
				aria-expanded="false"
				onclick={() => corner.set('open')}
			>
				<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
				<span class="words">
					{#if presence.known}
						<span><Roll value={people.length} /> around</span>
					{:else}
						<span>Looking around…</span>
					{/if}
					{#if fresh}
						<span class="new mono" transition:pop>
							<Roll value={shownCount(fresh)} /> new<span class="sr-only"> in the rooms</span>
						</span>
					{/if}
				</span>
				<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="m4 9.5 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
				<ActiveLine />
				<span class="sr-only">. Show the map of who is where</span>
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

	/*
	 * A grid, as Home's is, so that the second line starts under the words,
	 * clear of the dot (ActiveLine.svelte): the dot, the words with what is
	 * new beside them, the chevron. The first row is as tall as the count of
	 * what is new, so the button is one height with it and without. Named as
	 * a button too, so that its padding holds over a small button's
	 * (src/app.css) whichever of the two rules the page meets last.
	 */
	.btn.open {
		display: inline-grid;
		grid-template-columns: auto 1fr auto;
		grid-template-rows: 16px;
		align-content: center;
		gap: 4px 7px;
		min-height: 34px;
		padding: 8px 10px 7px;
		text-align: left;
		box-shadow: var(--shadow-tool);
	}

	.words {
		display: flex;
		align-items: center;
		gap: 7px;
	}

	/* How much is new in the rooms: set as a room's count is on Home, in the site's ink rather than a room's. */
	.new {
		padding: 1px 6px;
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1.4;
		color: var(--bg-elevated);
		background: var(--text-primary);
		border-radius: 999px;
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
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.9rem * var(--mono-scale));
		font-weight: 600;
		letter-spacing: var(--mono-tracking);
		color: var(--text-secondary);
	}

	.fold {
		width: 30px;
		min-height: 28px;
		padding: 0;
		color: var(--text-tertiary);
	}

	.alone {
		margin: 0;
	}

	/* The cluster at large, set off from who is here, its dot under the heading's. */
	.cluster {
		margin: 0 -8px -6px;
		padding-top: 6px;
		border-top: var(--edge) solid var(--border-subtle);
	}
</style>
