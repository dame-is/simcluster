<script lang="ts">
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { isOpen, picksOf, seesResults, standing, timeLeft } from '#lib/data/polls.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { Poll } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import PinIcon from '#lib/talk/PinIcon.svelte';
	import { pinLine, type Pin } from '#lib/talk/pins.ts';
	import { pollHref } from '#lib/talk/spots.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';

	/**
	 * A poll: its question, who asked and when, and a row for each answer.
	 *
	 * While a member can vote, each row is a button. In a single-answer poll
	 * pressing one is the vote. Where several answers may be picked, pressing
	 * marks and unmarks them, and where they are ranked, pressing them in turn
	 * numbers them 1, 2, 3; either way a Vote button sends the picks.
	 *
	 * Once they can see how the votes stand (they have voted, the poll has
	 * closed, or whoever asked chose to show everyone), each row also carries
	 * a bar as long as its share and the share itself. A ranked poll shows
	 * its last round, and each answer that went out says in which; on the
	 * poll's own page (`big`), each round can be looked at.
	 *
	 * In the polls' list (`href` given) the question links to the poll's own
	 * page, with its comments; on that page it is the heading.
	 *
	 * Whoever may pin things in the rooms can pin a poll to the top of the
	 * polls from its "…" menu (src/lib/talk/pins.ts). A pinned poll says so
	 * over its question, and for how long.
	 *
	 * A poll from someone hidden from the member (src/lib/blocks) is a stub:
	 * no question, no answers and no name, and nothing to vote on.
	 */
	let {
		poll,
		comments = 0,
		href,
		big = false,
		pin = null
	}: {
		poll: Poll;
		comments?: number;
		/** Where the poll's own page is, from the list. */
		href?: string;
		/** Whether this is the poll's own page. */
		big?: boolean;
		/** The group's pin on it, if it is pinned. */
		pin?: Pin | null;
	} = $props();

	const veil = $derived(hidden.veilOf(poll));
	const me = $derived(store.me?.id ?? null);
	const open = $derived(isOpen(poll, clock.now));
	const mine = $derived(picksOf(poll, me));
	const shows = $derived(seesResults(poll, me, clock.now));
	const stand = $derived(standing(poll));
	const total = $derived(poll.votes.length);
	const single = $derived(poll.method === 'single');
	const ranked = $derived(poll.method === 'ranked');

	/** Whether the member has asked to change their vote. */
	let changing = $state(false);
	const votable = $derived(open && !!me && (mine === null || changing));

	/** The answers marked so far, before Vote is pressed: in order, if the poll is ranked. */
	let picked = $state<number[]>([]);
	const same = $derived(
		!!mine && mine.length === picked.length && mine.every((p, k) => p === picked[k])
	);

	/** The member's last vote here, so its rows can show that it is still on its way. */
	let sent = $state<string | null>(null);
	const saving = $derived(store.sending(sent));

	function press(i: number) {
		if (single) return cast([i]);
		if (picked.includes(i)) picked = picked.filter((p) => p !== i);
		else picked = [...picked, i];
	}

	function cast(picks: number[]) {
		changing = false;
		picked = [];
		if (mine && mine.length === picks.length && mine.every((p, k) => p === picks[k])) return;
		sent = store.vote(poll.id, picks);
	}

	function change() {
		changing = true;
		picked = single ? [] : [...(mine ?? [])];
	}

	function keep() {
		changing = false;
		picked = [];
	}

	function takeBack() {
		keep();
		store.unvote(poll.id);
	}

	const ORDINAL = new Intl.PluralRules('en', { type: 'ordinal' });
	const SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
	const nth = (n: number) => `${n}${SUFFIX[ORDINAL.select(n)]}`;

	/** The answers named together: "Tea", "Tea and Coffee". */
	const names = (list: readonly number[]) => {
		const words = list.map((i) => poll.options[i]);
		return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0];
	};

	/** What the runoff came to, in a sentence, once there is something to say. */
	const outcome = $derived.by(() => {
		const run = stand.runoff;
		if (!run || !run.winners.length) return null;
		const rounds = run.rounds.length;
		const after = rounds === 1 ? 'in the first round' : `after ${rounds} rounds`;
		if (run.winners.length > 1)
			return `${names(run.winners)} ${open ? 'are' : 'were'} level ${after}.`;
		return `${names(run.winners)} ${open ? 'leads' : 'won'} ${after}.`;
	});
</script>

{#if veil}
	<article
		class="card poll"
		data-big={big || undefined}
		data-pinned={pin ? true : undefined}
		data-veiled
	>
		{#if pin}
			<p class="pinned small"><PinIcon size={13} />{pinLine(pin, clock.now)}</p>
		{/if}
		{#if big}
			<Veiled {veil} what="poll" ids={[poll.id]} />
		{:else}
			<a class="q" {href}>{sayVeiled(veil, 'poll')}</a>
			{#if comments}<p class="small muted">{count(comments, 'comment')}</p>{/if}
		{/if}
	</article>
{:else}
	<article class="card poll" data-big={big || undefined} data-pinned={pin ? true : undefined}>
		{#if pin}
			<p class="pinned small"><PinIcon size={13} />{pinLine(pin, clock.now)}</p>
		{/if}
		{#if big}
			<h2 class="display q">{poll.question}</h2>
		{:else}
			<a class="q" {href}>{poll.question}</a>
		{/if}
		<div class="by">
			<Disc author={poll.by} size={22} peek /><Byline by={poll.by} at={poll.at} />
			<ModMenu
				class="by-more"
				collection={COLLECTIONS.poll}
				id={poll.id}
				by={poll.by}
				what="this poll"
				link={pollHref(poll.id)}
				pinnable
			/>
		</div>

		{#if votable && !single}
			<p class="small how">
				{ranked
					? 'Press the answers in order of preference: your first choice first. Rank as many as you like, and press one again to take it out.'
					: 'Pick as many answers as you like.'}
			</p>
		{/if}

		<ul class="answers" aria-label="Answers">
			{#each poll.options as option, i (i)}
				{const rank = $derived(votable ? picked.indexOf(i) : (mine?.indexOf(i) ?? -1))}
				{const chosen = $derived(rank >= 0)}
				{const share = $derived(stand.shares[i])}
				{const won = $derived(!open && stand.leaders.includes(i))}
				{#snippet row()}
					{#if shows && share !== null}
						<span class="fill" style:width="{share}%" aria-hidden="true"></span>
					{/if}
					<span class="o">
						{#if ranked && (votable || chosen)}
							<span class="rank mono" data-on={chosen || undefined} aria-hidden="true">
								{chosen ? rank + 1 : ''}
							</span>
						{:else if !single && votable}
							<span class="box" data-on={chosen || undefined} aria-hidden="true">
								{#if chosen}
									<svg viewBox="0 0 16 16" width="12" height="12">
										<path
											d="m3 8.5 3.2 3L13 4.5"
											fill="none"
											stroke="currentColor"
											stroke-width="2.4"
										/>
									</svg>
								{/if}
							</span>
						{/if}
						<span>{option}</span>
						{#if chosen && !votable && !ranked}
							<svg class="tick" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								<path d="m3 8.5 3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2" />
							</svg>
						{/if}
						{#if chosen}
							<span class="sr-only">
								{ranked ? `(your ${nth(rank + 1)} choice)` : votable ? '(picked)' : '(your vote)'}
							</span>
						{/if}
					</span>
					{#if shows}
						<span class="n mono">
							{#if share === null}
								Out in round {stand.outIn[i]}
							{:else}
								{share}%<span class="sr-only">
									, {count(stand.counts[i], 'vote')}{ranked ? ' in the last round' : ''}
								</span>
							{/if}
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
							onclick={() => press(i)}
						>
							{@render row()}
						</button>
					{:else}
						<div
							class="answer"
							data-chosen={chosen || undefined}
							data-won={won || undefined}
							data-out={(shows && share === null) || undefined}
							data-saving={(chosen && saving) || undefined}
						>
							{@render row()}
						</div>
					{/if}
				</li>
			{/each}
		</ul>

		{#if votable && !single}
			<div class="send" in:fold>
				<button
					class="btn"
					data-kind="primary"
					data-size="small"
					type="button"
					disabled={!picked.length || same}
					onclick={() => cast(picked)}
				>
					{mine ? 'Save your vote' : 'Vote'}
				</button>
				{#if picked.length && !mine}
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => (picked = [])}
					>
						Clear
					</button>
				{/if}
			</div>
		{/if}

		{#if shows && outcome}
			<p class="small outcome">{outcome}</p>
		{/if}

		{#if big && shows && stand.runoff && stand.runoff.rounds.length > 1}
			<details class="rounds">
				<summary>How it was counted, round by round</summary>
				<ol>
					{#each stand.runoff.rounds as round, r (r)}
						<li>
							<span class="mono r">Round {r + 1}</span>
							<span>
								{poll.options
									.map((option, i) => ({ option, n: round.counts[i], i }))
									.filter(({ i }) => stand.outIn[i] === null || stand.outIn[i]! > r)
									.sort((a, b) => b.n - a.n)
									.map(({ option, n }) => `${option} ${n}`)
									.join(', ')}.
								{#if round.out.length}
									{names(round.out)}
									{round.out.length > 1 ? 'go' : 'goes'} out{round.drawn ? ', by a draw' : ''}.
								{/if}
							</span>
						</li>
					{/each}
				</ol>
				<p class="small muted">
					Each vote counts for the highest answer on it that is still in. When answers tie for
					fewest, the one with fewer in the latest round where they differed goes out. If they never
					differed, a draw decides, and every member’s app draws the same way.
				</p>
			</details>
		{/if}

		<p class="meta small">
			<span><Roll value={total} /> {total === 1 ? 'vote' : 'votes'}</span>
			{#if !single}
				<span aria-hidden="true">·</span>
				<span>{ranked ? 'Ranked choice' : 'Pick any number'}</span>
			{/if}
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
					{single ? 'Pick another answer, or' : 'Change your picks, or'}
					<button class="link" type="button" onclick={takeBack}>take your vote back</button>.
					<button class="link" type="button" onclick={keep}>Keep it as it was</button>
				{:else}
					<button class="link" type="button" onclick={change}>Change your vote</button>
				{/if}
			</p>
		{/if}
	</article>
{/if}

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

	/* A pinned poll in the list, edged in the room's colour, with what pins it over its question. */
	.poll[data-pinned]:not([data-big]) {
		border-color: color-mix(in srgb, var(--room) 55%, var(--border-medium));
	}

	/* Close over the question it belongs to, rather than a whole gap away. */
	.pinned {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 -6px;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.pinned :global(svg) {
		flex: none;
		color: var(--room);
	}

	.q {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		color: var(--text-primary);
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	/* A poll hidden from the member: what its stub says, quietly. */
	.poll[data-veiled] {
		gap: 6px;
		background: transparent;
		border-style: dashed;
	}

	.poll[data-veiled] .q {
		font-size: 0.95rem;
		font-weight: 400;
		color: var(--text-tertiary);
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

	.by :global(.by-more) {
		margin-left: auto;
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

	/* A ranked answer's place in the member's order, or an empty ring for one not ranked yet. */
	.rank,
	.box {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 22px;
		height: 22px;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--on-room);
		border: var(--edge) solid var(--border-strong);
		border-radius: 50%;
	}

	.box {
		width: 18px;
		height: 18px;
		border-radius: 4px;
	}

	.rank[data-on],
	.box[data-on] {
		background: var(--room);
		border-color: var(--room);
	}

	.answer[data-out] {
		color: var(--text-secondary);
	}

	.how,
	.outcome {
		color: var(--text-secondary);
	}

	.outcome {
		font-weight: 600;
	}

	.send {
		display: flex;
		gap: 6px;
	}

	.rounds summary {
		font-size: 0.92rem;
		font-weight: 600;
		color: var(--text-accent);
		cursor: pointer;
	}

	.rounds ol {
		display: grid;
		gap: 6px;
		margin: 10px 0;
		font-size: 0.92rem;
	}

	.rounds li {
		display: grid;
		grid-template-columns: 5.5em minmax(0, 1fr);
		gap: 8px;
	}

	.rounds .r {
		color: var(--text-tertiary);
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
