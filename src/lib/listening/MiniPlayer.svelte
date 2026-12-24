<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fly } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { BOARD_QUERY } from '#lib/create/pages.ts';
	import { present, SAYS } from '#lib/ui/root.ts';
	import Art from './Art.svelte';
	import { player } from './player.svelte.ts';
	import { clockTime } from './time.ts';

	/**
	 * The little player, along the foot of every page while it has a track
	 * loaded (src/lib/listening/player.svelte.ts): one from plyr.fm, or a tape
	 * handed over by the music board in the Create room, whose cover goes back
	 * to the board, a level down from Music's front (src/lib/create/pages.ts).
	 * On a phone it sits just above the dock. Pages leave room for it through
	 * --player-space, which src/app.css sets while the player says on the root
	 * that it is out (src/lib/ui/root.ts).
	 */

	const track = $derived(player.track);
	const what = $derived(
		track ? (track.artist ? `${track.title} by ${track.artist}` : track.title) : ''
	);
	const length = $derived(player.duration || track?.seconds || 0);
</script>

{#if track}
	<section
		class="mini-player"
		aria-label="Player"
		{@attach () => present(SAYS.player)}
		transition:fly={{
			y: prefersReducedMotion.current ? 0 : 24,
			duration: prefersReducedMotion.current ? 0 : 240
		}}
	>
		{#if track.here}
			<a
				class="cover"
				href="{resolve('/create/music')}{BOARD_QUERY}"
				title="Open on the music board"
			>
				<Art candidates={[]} size={44} />
				<span class="sr-only">Open {what} on the music board, in Create</span>
			</a>
		{:else}
			<a
				class="cover"
				href={track.link}
				target="_blank"
				rel="noopener noreferrer"
				title="Open on plyr.fm"
			>
				<Art candidates={track.image ? [track.image] : []} size={44} covered={track.adult} />
				<span class="sr-only">Open {what} on plyr.fm</span>
			</a>
		{/if}
		<div class="what">
			<p class="title">{track.title}</p>
			<p class="by small">
				{#if player.problem}
					<span class="problem" role="status">{player.problem}</span>
				{:else}
					{track.artist || 'Unknown artist'}
				{/if}
			</p>
		</div>
		<div class="controls">
			<button
				class="icon"
				type="button"
				aria-label="Previous"
				title="Previous"
				onclick={() => player.previous()}
			>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
					<path d="M6 5h2.5v14H6zM19 5.5v13L9.5 12z" fill="currentColor" />
				</svg>
			</button>
			<button
				class="icon main"
				type="button"
				aria-label={player.playing ? `Pause ${what}` : `Play ${what}`}
				data-waiting={player.waiting && player.playing ? '' : undefined}
				onclick={() => player.toggle()}
			>
				<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
					{#if player.playing}
						<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
					{:else}
						<path d="M8 5.5v13l11-6.5z" fill="currentColor" />
					{/if}
				</svg>
			</button>
			<button
				class="icon"
				type="button"
				aria-label="Next"
				title="Next"
				disabled={!player.hasNext}
				onclick={() => player.next()}
			>
				<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
					<path d="M15.5 5H18v14h-2.5zM5 5.5v13l9.5-6.5z" fill="currentColor" />
				</svg>
			</button>
		</div>
		<label class="seek">
			<span class="sr-only">Position in {track.title}</span>
			<span class="mono time" aria-hidden="true">{clockTime(player.time)}</span>
			<input
				type="range"
				min="0"
				max={length || 1}
				step="1"
				value={Math.min(player.time, length || 1)}
				disabled={!length}
				style:--done="{length ? (Math.min(player.time, length) / length) * 100 : 0}%"
				aria-valuetext="{clockTime(player.time)} of {clockTime(length)}"
				oninput={(event) => player.seek(Number(event.currentTarget.value))}
			/>
			<span class="mono time" aria-hidden="true">{length ? clockTime(length) : '–:––'}</span>
		</label>
		<button
			class="icon close"
			type="button"
			aria-label="Stop and close the player"
			title="Close"
			onclick={() => player.close()}
		>
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
				<path
					d="M6 6l12 12M18 6L6 18"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
				/>
			</svg>
		</button>
	</section>
{/if}

<style>
	.mini-player {
		--room: var(--room-listening);
		--on-room: var(--on-room-listening);

		position: fixed;
		bottom: calc(var(--dock-space) - var(--player-space) + 12px);
		left: 50%;
		z-index: 40;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto minmax(160px, 260px) auto;
		gap: 12px;
		align-items: center;
		width: min(760px, calc(100vw - 2 * var(--page-edge)));
		padding: 8px 10px 8px 8px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: 1px solid var(--border-medium);
		border-top: 3px solid var(--room);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transform: translateX(-50%);
	}

	.cover {
		display: block;
		line-height: 0;
	}

	.what {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.title,
	.by {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title {
		font-weight: 650;
	}

	.by {
		color: var(--text-secondary);
	}

	.problem {
		color: var(--danger);
	}

	.controls {
		display: flex;
		gap: 2px;
		align-items: center;
	}

	.icon {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-pill);
		transition:
			background var(--motion-quick) var(--ease-soft),
			color var(--motion-quick) var(--ease-soft);
	}

	.icon:hover:not(:disabled) {
		color: var(--text-primary);
		background: var(--bg-tertiary);
	}

	.icon:disabled {
		cursor: default;
		opacity: 0.4;
	}

	.icon.main {
		width: 40px;
		height: 40px;
		color: var(--on-room);
		background: var(--room);
	}

	.icon.main:hover {
		color: var(--on-room);
		background: color-mix(in srgb, var(--room) 86%, var(--text-primary));
	}

	.icon.main[data-waiting] svg {
		animation: breathe 1.2s var(--ease-soft) infinite alternate;
	}

	@keyframes breathe {
		to {
			opacity: 0.45;
		}
	}

	.seek {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 8px;
		align-items: center;
	}

	.time {
		font-size: 0.74rem;
		color: var(--text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	input[type='range'] {
		width: 100%;
		height: 18px;
		margin: 0;
		appearance: none;
		cursor: pointer;
		background: transparent;
	}

	input[type='range']:disabled {
		cursor: default;
	}

	input[type='range']::-webkit-slider-runnable-track {
		height: 4px;
		background: linear-gradient(
			to right,
			var(--room) var(--done),
			var(--border-medium) var(--done)
		);
		border-radius: 2px;
	}

	input[type='range']::-moz-range-track {
		height: 4px;
		background: var(--border-medium);
		border-radius: 2px;
	}

	input[type='range']::-moz-range-progress {
		height: 4px;
		background: var(--room);
		border-radius: 2px;
	}

	input[type='range']::-webkit-slider-thumb {
		width: 12px;
		height: 12px;
		margin-top: -4px;
		appearance: none;
		background: var(--text-primary);
		border: 0;
		border-radius: 50%;
	}

	input[type='range']::-moz-range-thumb {
		width: 12px;
		height: 12px;
		background: var(--text-primary);
		border: 0;
		border-radius: 50%;
	}

	.close {
		width: 32px;
		height: 32px;
	}

	@media (max-width: 760px) {
		/* With the dock folded into the mark, it comes down beside the mark, narrower by as much (src/app.css, --dock-drop). */
		.mini-player {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			gap: 4px 10px;
			bottom: calc(var(--dock-space) - var(--player-space) - var(--dock-drop));
			width: calc(100vw - 2 * var(--page-edge) - var(--dock-aside-left) - var(--dock-aside-right));
			margin-left: calc((var(--dock-aside-left) - var(--dock-aside-right)) / 2);
			transition:
				bottom var(--dock-move),
				width var(--dock-step),
				margin-left var(--dock-step);
		}

		.seek {
			grid-row: 2;
			grid-column: 1 / -1;
		}

		.controls .icon:not(.main) {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.icon.main[data-waiting] svg {
			animation: none;
		}
	}
</style>
