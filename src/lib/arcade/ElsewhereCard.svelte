<script lang="ts">
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { bests } from './board.ts';
	import { ELSEWHERE, type ElsewhereId } from './elsewhere.ts';
	import { elsewhere } from './elsewhere.svelte.ts';
	import GameCard from './GameCard.svelte';
	import { period } from './period.svelte.ts';
	import Rows, { bones as rowBones } from './Rows.svelte';

	/**
	 * A game made and played somewhere else (./elsewhere.ts), as the Arcade's
	 * front page has it: what it is and who made it, a link out to it, and a
	 * board of members' scores.
	 */
	let { game: id, limit = 5 }: { game: ElsewhereId; limit?: number } = $props();

	const game = $derived(ELSEWHERE[id]);
	const scores = $derived(elsewhere.scores(id));
	const rows = $derived(
		bests(
			scores.filter((score) => score.at >= period.since),
			game.better
		)
			.slice(0, limit)
			.map(({ by, value, note }) => ({ by, note, shown: game.show(value) }))
	);
	const best = $derived(
		bests(
			scores.filter((score) => score.did === store.me?.id),
			game.better
		)[0]
	);
	/** Without the list of members, whose scores to show isn't known. */
	const status = $derived(!group.roster && group.membersFailed ? 'failed' : elsewhere.status(id));
	const missed = $derived(elsewhere.missed(id));
	const host = $derived(new URL(game.url).host);
	const yours = $derived(
		best
			? `Your best: ${game.show(best.value)}${best.note ? `, ${best.note}` : ''}`
			: status === 'reading'
				? 'Looking for your scores…'
				: status === 'read'
					? `You have no score saved yet. ${game.saving}`
					: 'Your scores didn’t load.'
	);
</script>

<GameCard name={game.name} about={game.about} art={game.art} best={yours}>
	{#snippet play()}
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
	{/snippet}

	<h3>Scoreboard</h3>
	{#if rows.length}
		<Rows {rows} />
	{:else if status === 'reading'}
		{@render rowBones(3)}
	{:else if status === 'read'}
		<p class="small muted">
			{period.span === 'week' ? 'No scores in the last 7 days.' : 'No scores yet. Be the first.'}
		</p>
	{/if}
	{#if status === 'failed'}
		<p class="small muted">
			{rows.length ? 'New scores couldn’t be looked for just now.' : 'The scores didn’t load.'}
		</p>
		{#if group.roster}
			<button class="btn again" data-size="small" type="button" onclick={() => elsewhere.read()}>
				Try again
			</button>
		{/if}
	{:else if missed}
		<p class="small muted">Scores by {count(missed, 'member')} couldn’t be read just now.</p>
	{/if}
	<p class="small muted">
		Made by <ClientLink href="https://bsky.app/profile/{game.maker}">@{game.maker}</ClientLink> and played
		at {host}. It isn’t counted in the standings.
	</p>
</GameCard>

<style>
	.again {
		justify-self: start;
	}
</style>
