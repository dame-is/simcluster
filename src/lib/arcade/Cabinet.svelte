<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { store } from '#lib/data/store.svelte.ts';
	import type { GameId } from '#lib/data/types.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import { GAMES, leaderboard } from './board.ts';
	import { placeOn, yourLine } from './cabinet.ts';
	import GameArt from './GameArt.svelte';
	import { MODES } from './modes.ts';
	import { period } from './period.svelte.ts';

	/**
	 * A game made here, as a cabinet on the Arcade's front page: its picture
	 * on the screen, its name, the high score and who holds it, and where you
	 * stand (./cabinet.ts). The whole cabinet is the way in to the game, which
	 * the mark in the screen's corner says, and the game's own page says how
	 * it is played and has its scoreboard (GameSide.svelte).
	 *
	 * `i` is its place among the cabinets: as the page opens they draw their
	 * pictures one after another (GameArt.svelte).
	 */
	let { game: id, i = 0 }: { game: GameId; i?: number } = $props();

	const game = $derived(GAMES[id]);
	const board = $derived(leaderboard(store.db.scores, id, Infinity, period.since));
	const top = $derived(board.at(0));
	const mine = $derived(placeOn(board, store.me?.id));
	const yours = $derived(
		yourLine(
			mine && { place: mine.place, shown: game.show(mine.row.value) },
			period.span,
			game.ranked && MODES[game.ranked].name
		)
	);
</script>

<!-- A cabinet until the scores have been read. -->
{#snippet bones()}
	<li class="cabinet">
		<div class="card">
			<i class="bone screen" data-shape="block"></i>
			<div class="words">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h2><i class="bone" style:--bone-w="74%"></i></h2>
				<p class="mono"><i class="bone" style:--bone-w="52%"></i></p>
				<p><i class="bone" style:--bone-w="64%"></i></p>
				<p class="mono"><i class="bone" style:--bone-w="46%"></i></p>
			</div>
		</div>
	</li>
{/snippet}

<li class="cabinet" style:--i={i}>
	<a class="card" href={resolve(game.path)} data-leading={mine?.place === 1 || undefined}>
		<div class="screen">
			<GameArt art={game.art} draws />
			<span class="go" aria-hidden="true">
				<svg viewBox="0 0 12 12" width="10" height="10"><path d="M3 1.5v9l7.5-4.5z" /></svg>
			</span>
		</div>
		<div class="words">
			<h2 class="display">{game.name}</h2>
			{#if top}
				<p class="hi mono">
					<span class="tag" aria-hidden="true">HI</span>
					<span class="sr-only">High score:</span>
					<strong><Roll value={game.show(top.value)} /></strong>
				</p>
				<p class="by">
					<Disc author={top.by} size={18} />
					<span class="who" aria-hidden="true">{top.by.name}</span>
				</p>
				<p class="you mono">{yours}</p>
			{:else}
				<p class="you mono">
					{period.span === 'week' ? 'No scores this week' : 'No scores yet. Be the first.'}
				</p>
			{/if}
		</div>
	</a>
</li>

<style>
	.cabinet {
		display: grid;
		min-width: 0;
	}

	.card {
		--name: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		--rim: color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		display: grid;
		grid-template-rows: auto 1fr;
		min-width: 0;
		overflow: hidden;
		color: inherit;
		text-decoration: none;
		transition:
			border-color var(--motion-quick) var(--ease-soft),
			translate var(--motion-quick) var(--ease-soft);
	}

	/* Ruled across like a screen, in a tint of the room's ink. */
	.screen {
		position: relative;
		display: grid;
		place-items: center;
		aspect-ratio: 5 / 3;
		color: var(--name);
		background:
			repeating-linear-gradient(
				to bottom,
				transparent 0 3px,
				color-mix(in srgb, var(--room) 6%, transparent) 3px 4px
			),
			color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		border-bottom: 1px solid var(--rim);
	}

	/* The screen's place while there is no picture: the same shape, with no ink of its own. */
	.bone.screen {
		height: auto;
		border: 0;
		border-radius: 0;
	}

	.screen :global(svg[data-draws]) {
		width: 40%;
		transition: scale var(--motion-quick) var(--ease-soft);
	}

	/* Pressing a cabinet plays its game. */
	.go {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		color: var(--on-room);
		background: var(--room);
		border-radius: 50%;
		transition: scale var(--motion-quick) var(--ease-soft);
	}

	.go svg {
		margin-left: 1px;
		fill: currentColor;
	}

	.words {
		display: grid;
		gap: 3px;
		align-content: start;
		min-width: 0;
		padding: 10px 12px 12px;
	}

	h2 {
		margin-bottom: 2px;
		font-size: 1.06rem;
	}

	.hi,
	.by {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.tag {
		font-weight: 600;
		color: var(--name);
	}

	.hi strong {
		font-weight: 600;
		white-space: nowrap;
	}

	.by {
		font-size: 0.9rem;
	}

	.who {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-secondary);
	}

	.you {
		margin-top: 2px;
		color: var(--text-tertiary);
	}

	.card[data-leading] .you {
		font-weight: 600;
		color: var(--name);
	}

	@media (hover: hover) {
		.card:hover {
			translate: 0 -2px;
			border-color: var(--rim);
		}

		.card:hover .screen :global(svg[data-draws]) {
			scale: 1.08;
		}

		.card:hover .go {
			scale: 1.15;
		}
	}

	.card:active {
		translate: 0 1px;
	}

	@media (prefers-reduced-motion: reduce) {
		.card:hover,
		.card:active {
			translate: none;
		}

		.card:hover .screen :global(svg[data-draws]),
		.card:hover .go {
			scale: none;
		}
	}
</style>
