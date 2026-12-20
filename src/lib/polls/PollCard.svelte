<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { choiceOf, isOpen, percents, seesResults, tally, timeLeft } from '#lib/data/polls.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { Poll } from '#lib/data/types.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import Roll from '#lib/ui/Roll.svelte';

	/**
	 * A poll: its question, who asked and when, and a row for each answer.
	 *
	 * While a member can vote, each row is a button. Once they can see how
	 * the votes stand (they have voted, the poll has closed, or whoever asked
	 * chose to show everyone), each row also carries a bar as long as its
	 * share and the share itself. So a poll that shows everyone how it stands
	 * is voted in by pressing its bars, and a member changing their vote
	 * presses a bar too.
	 *
	 * In the polls' list (`href` given) the question links to the poll's own
	 * page, with its comments; on that page (`big`) it is the heading.
	 */
	let {
		poll,
		comments = 0,
		href,
		big = false
	}: {
		poll: Poll;
		comments?: number;
		/** Where the poll's own page is, from the list. */
		href?: string;
		/** Whether this is the poll's own page. */
		big?: boolean;
	} = $props();

	const me = $derived(store.me?.id ?? null);
	const open = $derived(isOpen(poll, clock.now));
	const mine = $derived(choiceOf(poll, me));
	const shows = $derived(seesResults(poll, me, clock.now));
	const counts = $derived(tally(poll));
	const shares = $derived(percents(counts));
	const total = $derived(poll.votes.length);
	const most = $derived(Math.max(...counts));

	/** Whether the member has asked to change their vote. */
	let changing = $state(false);
	const votable = $derived(open && !!me && (mine === null || changing));

	/** The member's last vote here, so its row can show that it is still on its way. */
	let sent = $state<string | null>(null);
	const saving = $derived(store.sending(sent));

	function cast(choice: number) {
		changing = false;
		if (choice === mine) return;
		sent = store.vote(poll.id, choice);
	}

	function takeBack() {
		changing = false;
		store.unvote(poll.id);
	}
</script>

<article class="card poll" data-big={big || undefined}>
	{#if big}
		<h2 class="display q">{poll.question}</h2>
	{:else}
		<a class="q" {href}>{poll.question}</a>
	{/if}
	<div class="by"><Disc author={poll.by} size={22} /><Byline by={poll.by} at={poll.at} /></div>

	<ul class="answers" aria-label="Answers">
		{#each poll.options as option, i (i)}
			{const chosen = $derived(mine === i)}
			{const won = $derived(!open && total > 0 && counts[i] === most)}
			{#snippet row()}
				{#if shows}<span class="fill" style:width="{shares[i]}%" aria-hidden="true"></span>{/if}
				<span class="o">
					{option}
					{#if chosen}
						<svg class="tick" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							<path d="m3 8.5 3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2" />
						</svg>
						<span class="sr-only">(your vote)</span>
					{/if}
				</span>
				{#if shows}
					<span class="n mono">
						{shares[i]}%<span class="sr-only">, {count(counts[i], 'vote')}</span>
					</span>
				{/if}
			{/snippet}
			<li>
				{#if votable}
					<button
						class="answer"
						type="button"
						aria-pressed={chosen}
						data-chosen={chosen || undefined}
						data-saving={(chosen && saving) || undefined}
						onclick={() => cast(i)}
					>
						{@render row()}
					</button>
				{:else}
					<div
						class="answer"
						data-chosen={chosen || undefined}
						data-won={won || undefined}
						data-saving={(chosen && saving) || undefined}
					>
						{@render row()}
					</div>
				{/if}
			</li>
		{/each}
	</ul>

	<p class="meta small">
		<span><Roll value={total} /> {total === 1 ? 'vote' : 'votes'}</span>
		<span aria-hidden="true">·</span>
		<span>{timeLeft(poll, clock.now)}</span>
		{#if !shows}
			<span aria-hidden="true">·</span>
			<span>Results show once you vote</span>
		{/if}
		{#if href}
			<span aria-hidden="true">·</span>
			<a href="{href}#comments">{count(comments, 'comment')}</a>
		{/if}
	</p>

	{#if open && mine !== null}
		<p class="small change">
			{#if changing}
				Pick another answer, or
				<button class="link" type="button" onclick={takeBack}>take your vote back</button>.
				<button class="link" type="button" onclick={() => (changing = false)}>Keep it</button>
			{:else}
				<button class="link" type="button" onclick={() => (changing = true)}>
					Change your vote
				</button>
			{/if}
		</p>
	{/if}
</article>

<style>
	.poll {
		display: grid;
		gap: 12px;
		padding: 16px 18px;
	}

	.poll[data-big] {
		gap: 14px;
		padding: 20px;
		border-color: var(--room);
	}

	.q {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		color: var(--text-primary);
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	a.q:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	h2.q {
		font-size: 1.5rem;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.answers {
		display: grid;
		gap: 6px;
	}

	.answer {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 40px;
		padding: 8px 12px;
		overflow: hidden;
		font: inherit;
		text-align: left;
		color: var(--text-primary);
		background: var(--bg-secondary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		isolation: isolate;
	}

	/* Something to press: on the card's own paper, where a result sits on the page's. */
	button.answer {
		background: var(--bg-elevated);
		cursor: pointer;
		transition:
			border-color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	button.answer:hover {
		border-color: var(--room);
	}

	.answer[data-chosen] {
		font-weight: 700;
		border-color: var(--room);
	}

	.answer[data-won] {
		font-weight: 700;
	}

	.answer[data-saving] {
		animation: saving 1.2s var(--ease-soft) infinite alternate;
	}

	@keyframes saving {
		to {
			border-color: var(--border-medium);
		}
	}

	/* The share, as a bar under the words. */
	.fill {
		position: absolute;
		inset: 0 auto 0 0;
		z-index: -1;
		background: color-mix(in srgb, var(--room) 22%, transparent);
		transition: width var(--motion-travel) var(--ease-soft);
	}

	.answer[data-chosen] .fill,
	.answer[data-won] .fill {
		background: color-mix(in srgb, var(--room) 38%, transparent);
	}

	.o {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.tick {
		flex: none;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.n {
		flex: none;
		color: var(--text-secondary);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 8px;
		color: var(--text-tertiary);
	}

	.meta a {
		color: var(--text-secondary);
	}

	.change {
		color: var(--text-secondary);
	}

	.link {
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.change .link + .link {
		margin-left: 8px;
	}

	@media (prefers-reduced-motion: reduce) {
		.answer[data-saving] {
			animation: none;
		}

		.fill {
			transition: none;
		}
	}

	@media (max-width: 760px) {
		.poll,
		.poll[data-big] {
			padding: 14px 16px;
		}

		h2.q {
			font-size: 1.3rem;
		}
	}
</style>
