<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { bests } from './board.ts';
	import { placeOn, yourLine } from './cabinet.ts';
	import { ELSEWHERE, onBoard, type ElsewhereId } from './elsewhere.ts';
	import { elsewhere } from './elsewhere.svelte.ts';
	import GameArt from './GameArt.svelte';
	import { period } from './period.svelte.ts';
	import Rows, { bones as rowBones } from './Rows.svelte';

	/**
	 * A game made and played somewhere else (./elsewhere.ts), as the wide
	 * cabinet at the head of the Arcade's front page. Its screen has its
	 * picture, its name, who made it and the high score on each of its boards.
	 * Under the screen are the link out to it, where you stand (./cabinet.ts)
	 * and anything that went wrong reading the scores. It has no page here, so
	 * what it is and its boards unfold from its foot.
	 *
	 * Who leads and where you stand are said only once the boards can be gone
	 * by (`sure` in ./elsewhere.svelte.ts). Until then the screen shows bones,
	 * and if the scores never loaded it says so and gives your own best alone.
	 */
	let { game: id, limit = 5 }: { game: ElsewhereId; limit?: number } = $props();

	const game = $derived(ELSEWHERE[id]);
	const scores = $derived(elsewhere.scores(id));
	const status = $derived(elsewhere.status(id));
	/** Whether the boards can be gone by: not while they are read, nor when they never were. */
	const sure = $derived(elsewhere.sure(id));
	const mine = $derived(scores.filter((score) => score.did === store.me?.id));
	const boards = $derived(
		game.boards.map((way) => {
			const all = sure
				? bests(
						onBoard(scores, way.id).filter((score) => score.at >= period.since),
						game.better
					)
				: [];
			const stand = placeOn(all, store.me?.id);
			/** Your own best is read from your own server, so it is known when the board is not. */
			const best = bests(onBoard(mine, way.id), game.better).at(0);
			return {
				...way,
				top: all.at(0),
				/** Where you stand on it, as in "You 24:09.25, 3rd on mobile", or your best alone. */
				yours: stand
					? `${yourLine({ place: stand.place, shown: game.show(stand.row.value) }, period.span)} ${way.how}`
					: !sure && status === 'failed' && best
						? `You ${game.show(best.value)} ${way.how}`
						: null,
				rows: all
					.slice(0, limit)
					.map(({ by, value, note }) => ({ by, note, shown: game.show(value) }))
			};
		})
	);
	const missed = $derived(elsewhere.missed(id));
	const host = $derived(new URL(game.url).host);
	const placed = $derived(boards.flatMap((board) => (board.yours ? [board.yours] : [])));
	const yours = $derived(
		placed.length
			? placed
			: status === 'reading'
				? ['Looking for your scores…']
				: status === 'failed' && !sure
					? []
					: mine.length
						? [
								mine.every((score) => score.board === null)
									? game.unplaced
									: yourLine(null, period.span)
							]
						: ['No score saved yet']
	);
	const none = $derived(
		!sure ? 'didn’t load' : period.span === 'week' ? 'none this week' : 'none yet'
	);
	let open = $state(false);
	const uid = $props.id();
</script>

<!-- A wide cabinet until the scores have been read. -->
{#snippet bones()}
	<li class="cabinet card">
		<i class="bone screen" data-shape="block"></i>
		<div class="controls">
			<i class="bone" data-shape="block" style:--bone-w="4.6em"></i>
			<p class="yours mono"><i class="bone" style:--bone-w="12em"></i></p>
		</div>
		<div class="more"><i class="bone" style:--bone-w="8em"></i></div>
	</li>
{/snippet}

<li class="cabinet card">
	<div class="screen">
		<div class="art"><GameArt art={game.art} draws /></div>
		<div class="title">
			<h2 class="display">{game.name}</h2>
			<p class="by">by @{game.maker}, played at {host}</p>
		</div>
		<ul class="his mono" aria-label="High scores">
			{#each boards as board (board.id)}
				<li>
					<span class="way">{boards.length > 1 ? board.name : 'HI'}</span>
					{#if board.top}
						<strong><Roll value={game.show(board.top.value)} /></strong>
						<Disc author={board.top.by} size={16} />
						<span class="who" aria-hidden="true">{board.top.by.name}</span>
					{:else if status === 'reading'}
						<i class="bone" style:--bone-w="7em"></i>
					{:else}
						<span class="dim">{none}</span>
					{/if}
				</li>
			{/each}
		</ul>
	</div>

	<div class="controls">
		<a
			class="btn"
			data-kind="primary"
			href={game.url}
			target="_blank"
			rel="noopener noreferrer"
			aria-label="Play {game.name} at {host}, in a new tab"
		>
			Play
			<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
				<path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" stroke-width="1.6" />
			</svg>
		</a>
		<div class="notes">
			<ul class="yours mono">
				{#each yours as line (line)}
					<li>{line}</li>
				{/each}
			</ul>
			{#if status === 'failed'}
				<p class="trouble small muted">
					{sure ? 'New scores couldn’t be looked for just now.' : 'The scores didn’t load.'}
					{#if group.roster}
						<button class="btn" data-size="small" type="button" onclick={() => elsewhere.read()}>
							Try again
						</button>
					{/if}
				</p>
			{:else if missed}
				<p class="trouble small muted">
					Scores by {count(missed, 'member')} couldn’t be read just now.
				</p>
			{/if}
		</div>
	</div>

	<button
		class="more"
		type="button"
		aria-expanded={open}
		aria-controls="{uid}-more"
		data-open={open || undefined}
		onclick={() => (open = !open)}
	>
		Scores and about
		<svg class="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</button>
	{#if open}
		<div id="{uid}-more" class="unfolded" transition:fold>
			<p class="about">{game.about}</p>
			<div class="boards">
				{#each boards as board (board.id)}
					<div class="board">
						<h3>Scoreboard{boards.length > 1 ? `: ${board.name}` : ''}</h3>
						{#if board.rows.length}
							<Rows rows={board.rows} />
						{:else if status === 'reading'}
							{@render rowBones(3)}
						{:else if sure}
							<p class="small muted">
								{period.span === 'week'
									? 'No scores in the last 7 days.'
									: 'No scores yet. Be the first.'}
							</p>
						{:else}
							<p class="small muted">This board didn’t load.</p>
						{/if}
					</div>
				{/each}
			</div>
			{#if sure && !mine.length}
				<p class="small muted">You have no score saved yet. {game.saving}</p>
			{/if}
			<p class="small muted">
				Made by <ClientLink href="https://bsky.app/profile/{game.maker}">@{game.maker}</ClientLink>.
				Play opens it at {host}, in a new tab.
			</p>
		</div>
	{/if}
</li>

<style>
	.cabinet {
		--dim: color-mix(in srgb, var(--text-on-accent) 74%, var(--fill-primary));
		--edge-in: 16px;
		display: grid;
		grid-column: 1 / -1;
		min-width: 0;
		overflow: hidden;
	}

	/* The screen is the one filled thing on the page: ink, with the room's ink for the picture. */
	.screen {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-areas:
			'art title'
			'his his';
		gap: 14px 16px;
		align-items: center;
		padding: var(--edge-in);
		color: var(--text-on-accent);
		background:
			repeating-linear-gradient(
				to bottom,
				transparent 0 3px,
				color-mix(in srgb, var(--text-on-accent) 5%, transparent) 3px 4px
			),
			var(--fill-primary);
	}

	/* The screen's place while there is nothing to show on it: as tall as the screen will be. */
	.bone.screen {
		display: block;
		height: 178px;
		padding: 0;
		border-radius: 0;
	}

	.screen :global(.bone) {
		--bone: color-mix(in srgb, var(--text-on-accent) 24%, transparent);
		--bone-lit: color-mix(in srgb, var(--text-on-accent) 30%, transparent);
	}

	.art {
		display: grid;
		grid-area: art;
		place-items: center;
		width: 72px;
		aspect-ratio: 1;
		color: var(--on-room);
		background: var(--room);
		border-radius: var(--radius-control);
		/* A palette whose inks are greys has the room's ink close to the screen's: the edge keeps the box. */
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--text-on-accent) 38%, transparent);
	}

	.art :global(svg) {
		width: 68%;
	}

	.title {
		display: grid;
		grid-area: title;
		gap: 4px;
		min-width: 0;
	}

	h2 {
		font-size: 1.3rem;
	}

	.by {
		font-size: 0.86rem;
		color: var(--dim);
	}

	/* The high scores, ruled off from the name as a board on the screen. */
	.his {
		display: grid;
		grid-area: his;
		gap: 6px;
		min-width: 0;
		padding-top: 12px;
		border-top: 1px dashed color-mix(in srgb, var(--text-on-accent) 34%, transparent);
	}

	.his li {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.way {
		flex: none;
		min-width: 4.4em;
		color: var(--dim);
	}

	.his strong {
		font-weight: 600;
		white-space: nowrap;
	}

	.who {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.who,
	.dim {
		color: var(--dim);
	}

	.controls {
		display: flex;
		align-items: center;
		gap: 16px;
		min-width: 0;
		padding: 12px var(--edge-in);
	}

	.controls .btn {
		flex: none;
	}

	.notes {
		display: grid;
		flex: 1;
		gap: 4px;
		min-width: 0;
	}

	.yours {
		display: grid;
		gap: 2px;
		color: var(--text-tertiary);
	}

	.trouble {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 12px;
	}

	.more {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 44px;
		padding: 0 var(--edge-in);
		font-size: 0.9rem;
		font-weight: 600;
		text-align: left;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-top: 1px solid var(--border-subtle);
		cursor: pointer;
	}

	@media (hover: hover) {
		.more:hover {
			background: var(--bg-secondary);
		}
	}

	.chevron {
		flex: none;
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.more[data-open] .chevron {
		rotate: 180deg;
	}

	.unfolded {
		display: grid;
		gap: 14px;
		padding: 16px var(--edge-in);
		border-top: 1px solid var(--border-subtle);
	}

	.about {
		max-width: 62ch;
	}

	.boards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
		gap: 16px var(--cell);
	}

	.board {
		display: grid;
		gap: 8px;
		align-content: start;
	}

	/* A window wider than a phone has room for the button that unfolds the rest beside where you stand. */
	@media (min-width: 761px) {
		.cabinet {
			--edge-in: 24px;
			grid-template-columns: minmax(0, 1fr) auto;
		}

		.screen,
		.unfolded {
			grid-column: 1 / -1;
		}

		.screen {
			column-gap: 24px;
			padding-block: 20px;
		}

		.bone.screen {
			height: 232px;
		}

		.art {
			width: 104px;
		}

		h2 {
			font-size: 1.6rem;
		}

		.more {
			border-top: 0;
			border-left: 1px solid var(--border-subtle);
		}
	}

	/* And a wide one for the high scores beside the name. */
	@media (min-width: 1000px) {
		.screen {
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-areas: 'art title his';
		}

		.bone.screen {
			height: 144px;
		}

		.his {
			gap: 8px;
			min-width: 17rem;
			max-width: 26rem;
			padding: 0 0 0 24px;
			border-top: 0;
			border-left: 1px dashed color-mix(in srgb, var(--text-on-accent) 34%, transparent);
		}
	}
</style>
