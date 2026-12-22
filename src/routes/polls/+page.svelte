<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { DURATIONS, isOpen, timeLeft } from '#lib/data/polls.ts';
	import { POLL_OPTION, POLL_OPTIONS, POLL_QUESTION, store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { PollMethod, PollResults } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import PollCard from '#lib/polls/PollCard.svelte';
	import { roomById } from '#lib/rooms.ts';
	import PinIcon from '#lib/talk/PinIcon.svelte';
	import { pinnedFirst, pinsOn } from '#lib/talk/pins.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fold, fresh, moved, thumb } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	const room = roomById('polls')!;

	/*
	 * What the group has pinned to the top of the polls (src/lib/talk/pins.ts),
	 * by the poll's id. The latest pinned goes first, and a pin for a set time
	 * comes down by itself.
	 */
	const pins = $derived(pinsOn(store.shared?.pins ?? [], 'poll'));

	// The poll that is open is in the address, so a poll can be linked to.
	const openId = $derived(page.url.searchParams.get('poll'));
	const open = $derived(store.db.polls.find((poll) => poll.id === openId) ?? null);
	const openPin = $derived(open ? (pins.get(open.id) ?? null) : null);
	const comments = $derived(
		open ? store.db.comments.filter((comment) => comment.poll === open.id) : []
	);
	const linkTo = (id: string) => resolve(`/polls?poll=${encodeURIComponent(id)}`);

	// A poll asked by someone hidden from the member is a stub, with everyone else's comments under
	// it (src/lib/blocks). Nobody here can comment on it while it is one.
	const veil = $derived(open ? hidden.veilOf(open) : null);

	/** How many comments each poll has. */
	const talk = $derived.by(() => {
		const out = new Map<string, number>();
		for (const { poll } of store.db.comments) out.set(poll, (out.get(poll) ?? 0) + 1);
		return out;
	});

	// Whatever is pinned, then the newest first; or only those still taking votes.
	let only = $state<'all' | 'open'>('all');
	const polls = $derived(
		pinnedFirst(
			store.db.polls
				.filter((poll) => only === 'all' || isOpen(poll, clock.now))
				.sort((a, b) => b.at - a.at),
			(poll) => poll.id,
			pins
		)
	);

	// Beside an open poll: the others, in the same order, as far as a short list goes.
	const SHOWN = 6;
	const others = $derived(
		pinnedFirst(
			store.db.polls.filter((poll) => poll.id !== openId).sort((a, b) => b.at - a.at),
			(poll) => poll.id,
			pins
		)
	);

	/* ── Asking ── */

	let compose = $state<ReturnType<typeof Compose>>();
	let question = $state('');
	let options = $state(['', '']);
	let results = $state<PollResults>('voters');
	let method = $state<PollMethod>('single');

	/** The ways a poll can be voted in, as the form offers them, with a short name for the fold. */
	const METHODS: { value: PollMethod; label: string; short: string; hint?: string }[] = [
		{ value: 'single', label: 'One answer each', short: 'one answer each' },
		{ value: 'multiple', label: 'As many answers as they like', short: 'several answers' },
		{
			value: 'ranked',
			label: 'Rank the answers in order',
			short: 'ranked',
			hint: 'Counted by instant runoff: the answer with the fewest first choices goes out and its votes move to their next choice, until one answer has more than half.'
		}
	];
	/** How long it runs: a place in DURATIONS, or 'date' for until a date and time. */
	let length = $state('0');
	let until = $state('');

	/** When the poll would close if put up now: null for no end, NaN when the date is not one yet. */
	function closesAt(now: number): number | null {
		if (length === 'date') {
			const at = until ? new Date(until).getTime() : Number.NaN;
			return Number.isFinite(at) ? at : Number.NaN;
		}
		const ms = DURATIONS[Number(length)]?.ms ?? null;
		return ms === null ? null : now + ms;
	}

	const filled = $derived(options.filter((option) => option.trim()).length);
	const dateBad = $derived(
		length === 'date' && until !== '' && !((closesAt(clock.now) ?? 0) > clock.now)
	);
	const ready = $derived(
		!!question.trim() && filled >= 2 && (length !== 'date' || (until !== '' && !dateBad))
	);

	/** The earliest a poll can be set to close, for the date field: the next minute, local time. */
	const soonest = $derived.by(() => {
		const at = new Date(clock.now + 60_000);
		at.setSeconds(0, 0);
		return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
	});

	// The poll that was put up last, so the button can say whether it is still on its way.
	let sent = $state<string | null>(null);

	function ask(event: SubmitEvent) {
		event.preventDefault();
		const closes = closesAt(Date.now());
		if (closes !== null && !(closes > Date.now())) return;
		const id = store.startPoll(question, options, results, closes, method);
		if (!id) return;
		const asked = { question, options, results, method, length, until };
		store.ifRefused(id, () => {
			if (question.trim() || filled) return;
			({ question, options, results, method, length, until } = asked);
		});
		sent = id;
		question = '';
		options = ['', ''];
		results = 'voters';
		method = 'single';
		length = '0';
		until = '';
		only = 'all';
		compose?.close();
	}

	/* ── Deleting ── */

	/** The poll whose delete is waiting to be confirmed, so moving to another poll does not carry it over. */
	let confirming = $state<string | null>(null);
	const ownPoll = $derived(!!open && !!store.me && open.by.id === store.me.id);

	/** Delete the open poll. Like every write here it goes at once, and comes back with a reason if refused. */
	function remove() {
		if (!open) return;
		void store.removePoll(open.id);
		confirming = null;
		void goto(resolve('/polls'));
	}

	/* ── Commenting ── */

	/** Comments written and not sent yet, by the poll's id. */
	const drafts = new SvelteMap<string, string>();
	const body = $derived(open ? (drafts.get(open.id) ?? '') : '');
	let said = $state<string | null>(null);

	function comment(event: SubmitEvent) {
		event.preventDefault();
		if (!open) return;
		const poll = open.id;
		const words = body;
		const id = store.comment(poll, words);
		if (!id) return;
		store.ifRefused(id, () => {
			if (!drafts.get(poll)?.trim()) drafts.set(poll, words);
		});
		said = id;
		drafts.delete(poll);
	}
</script>

<RoomShell {room} title={open ? (veil ? 'A hidden poll' : open.question) : room.name}>
	{#snippet bones()}
		<div class="polls" data-view={openId ? 'poll' : undefined}>
			<div class="column">
				{#if !openId && !display.phone}
					<div class="sort">
						<i class="bone" data-shape="block" style:--bone-w="3.4em" style:--bone-h="32px"></i>
						<i class="bone" data-shape="block" style:--bone-w="7em" style:--bone-h="32px"></i>
					</div>
				{/if}
				<ul class="list">
					{#each openId ? [3] : [3, 2, 4] as answers, i (i)}
						<li class="card stand-in">
							<span class="t"><i class="bone" style:--bone-w="{[64, 48, 72][i]}%"></i></span>
							<div class="by">
								<i class="bone" data-shape="disc" style:--bone-s="22px"></i>
								<i class="bone" style:--bone-w="9em"></i>
							</div>
							{#each { length: answers }, k (k)}
								<i class="bone" data-shape="block" style:--bone-h="40px"></i>
							{/each}
							<i class="bone" style:--bone-w="14em"></i>
						</li>
					{/each}
				</ul>
			</div>
			{#if !openId}{@render composeBones(4)}{/if}
		</div>
	{/snippet}

	{#if openId}
		<div class="polls" data-view="poll">
			<div class="column">
				{#if open}
					<!-- Another poll starts it again: what is marked in one is not marked in the next. -->
					{#key open.id}
						<PollCard poll={open} big pin={openPin} />
					{/key}
					{#if ownPoll}
						<div class="small yours">
							{#if confirming === open.id}
								<p>
									Delete this poll? Its votes and comments stop showing here, for everyone, and it
									can’t be brought back.
								</p>
								<div class="row">
									<button class="btn danger" data-size="small" type="button" onclick={remove}>
										Delete it
									</button>
									<button
										class="btn"
										data-kind="quiet"
										data-size="small"
										type="button"
										onclick={() => (confirming = null)}
									>
										Keep it
									</button>
								</div>
							{:else}
								<button class="link" type="button" onclick={() => (confirming = open.id)}>
									Delete this poll…
								</button>
							{/if}
						</div>
					{/if}
					{#if !veil}
						<p class="small muted aside">
							Votes are not secret: each one is kept in the voter’s own account, in the group’s
							space, where any member’s app can read it.
						</p>
					{/if}

					<!-- A comment that turns up while the poll is open opens its own space and is tinted for a
					     moment, and the count rolls up to take it in. Another poll starts both again. -->
					{#key open.id}
						<h3 id="comments">
							<Roll value={comments.length} />
							{comments.length === 1 ? 'comment' : 'comments'}
						</h3>
						{#each comments as c (c.id)}
							{const hid = $derived(hidden.veilOf(c))}
							<article class="card post" data-veiled={hid || undefined} in:fresh>
								{#if hid}
									<Veiled veil={hid} what="comment" ids={[c.id]} />
								{:else}
									<div class="by">
										<Disc author={c.by} size={26} peek /><Byline by={c.by} at={c.at} />
										<ModMenu
											class="by-more"
											collection={COLLECTIONS.reply}
											id={c.id}
											by={c.by}
											what="this comment"
										/>
									</div>
									<p class="text">{c.body}</p>
								{/if}
							</article>
						{/each}
					{/key}

					{#if veil}
						<div class="card form">
							<p class="small muted">
								{veil === 'mute'
									? 'Show the poll to comment on it.'
									: 'You can’t comment on this poll, because of a block.'}
							</p>
						</div>
					{:else if store.me}
						<div class="card form">
							<form onsubmit={comment}>
								<label class="label" for="poll-comment">Comment as {store.me.name}</label>
								<textarea
									id="poll-comment"
									class="field"
									rows="3"
									maxlength="4000"
									bind:value={() => body, (v) => open && drafts.set(open.id, v)}
									required></textarea>
								<BusyButton
									label="Post comment"
									doing="Posting"
									done="Posted"
									busy={store.sending(said)}
									ok={comments.some((c) => c.id === said)}
									data-kind="primary"
									type="submit"
									disabled={!body.trim()}
								/>
							</form>
						</div>
					{/if}
				{:else}
					<div class="card post">
						<h2>That poll is not here</h2>
						<p class="muted">
							It may have been deleted by whoever asked it, or taken down by the group.
						</p>
					</div>
				{/if}
			</div>

			{#if others.length}
				<aside class="side" aria-labelledby="polls-others" {@attach fades}>
					<h3 id="polls-others">Other polls</h3>
					<ul class="others">
						{#each others.slice(0, SHOWN) as poll (poll.id)}
							{const hid = $derived(hidden.veilOf(poll))}
							<li>
								<a href={linkTo(poll.id)}>
									<span class="t" data-veiled={hid || undefined}>
										{#if pins.has(poll.id)}<PinIcon class="t-pin" size={13} /><span class="sr-only">
												Pinned:
											</span>{/if}{hid ? sayVeiled(hid, 'poll') : poll.question}
									</span>
									<span class="small muted">
										{count(poll.votes.length, 'vote')} · {timeLeft(poll, clock.now)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
					{#if others.length > SHOWN}
						<p class="small">
							<a href={resolve('/polls')}>All {count(store.db.polls.length, 'poll')}</a>
						</p>
					{/if}
				</aside>
			{/if}
		</div>
	{:else}
		<div class="polls">
			<section class="column" aria-label="Polls">
				<!-- On a phone these go to the dock, with the button that asks a question. -->
				<DockTools label="Polls tools">
					<div class="sort switch" role="group" aria-label="Show" {@attach thumb}>
						<button
							class="btn"
							data-size="small"
							type="button"
							aria-pressed={only === 'all'}
							onclick={() => (only = 'all')}
						>
							All
						</button>
						<button
							class="btn"
							data-size="small"
							type="button"
							aria-pressed={only === 'open'}
							onclick={() => (only = 'open')}
						>
							Still open
						</button>
					</div>
					{#if display.phone}
						<button
							class="btn add"
							data-size="small"
							data-kind="primary"
							type="button"
							onclick={() => compose?.open()}
						>
							<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
								<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.8" />
							</svg>
							<span>Ask <span class="more">something</span></span>
						</button>
					{/if}
				</DockTools>

				<ul class="list">
					<!-- A new poll comes in at the top, and the rest part for it. -->
					{#each polls as poll, i (poll.id)}
						<li animate:moved={{ i }} in:fresh={{ parted: true }}>
							<PollCard
								{poll}
								comments={talk.get(poll.id) ?? 0}
								href={linkTo(poll.id)}
								pin={pins.get(poll.id) ?? null}
							/>
						</li>
					{/each}
				</ul>
				{#if !polls.length}
					<p class="muted">
						{only === 'open' && store.db.polls.length
							? 'No polls are open just now.'
							: 'Nobody has asked anything yet. Go first.'}
					</p>
				{/if}
				{#if store.db.polls.length}
					<p class="small muted aside">
						Votes are not secret: each one is kept in the voter’s own account, in the group’s space,
						where any member’s app can read it.
					</p>
				{/if}
			</section>

			<Compose
				bind:this={compose}
				title="Ask the group"
				action="Ask something"
				button={false}
				note="By default nobody sees how the votes stand until they have voted, or until the poll ends."
			>
				{#if store.me}
					<form onsubmit={ask}>
						<div>
							<label class="label" for="poll-question">Question</label>
							<input
								id="poll-question"
								class="field"
								maxlength={POLL_QUESTION}
								bind:value={question}
								required
							/>
						</div>

						<fieldset>
							<legend class="label">Answers</legend>
							{#each options as _, i (i)}
								<div class="option" in:fold>
									<input
										class="field"
										aria-label="Answer {i + 1}"
										placeholder="Answer {i + 1}"
										maxlength={POLL_OPTION}
										bind:value={options[i]}
									/>
									{#if options.length > 2}
										<button
											class="btn x"
											data-kind="quiet"
											data-size="small"
											type="button"
											onclick={() => (options = options.filter((_, k) => k !== i))}
										>
											<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
												<path
													d="m4 4 8 8m0-8-8 8"
													fill="none"
													stroke="currentColor"
													stroke-width="1.6"
												/>
											</svg>
											<span class="sr-only">Remove answer {i + 1}</span>
										</button>
									{/if}
								</div>
							{/each}
							{#if options.length < POLL_OPTIONS}
								<button
									class="btn"
									data-size="small"
									type="button"
									onclick={() => (options = [...options, ''])}
								>
									Add an answer
								</button>
							{/if}
						</fieldset>

						<details class="advanced">
							<summary>
								<span>Advanced</span>
								<span class="mono muted">
									{METHODS.find((m) => m.value === method)?.short} · {results === 'voters'
										? 'results after voting'
										: 'results for all'}
								</span>
							</summary>
							<div class="advanced-body">
								<fieldset>
									<legend class="label">How people vote</legend>
									{#each METHODS as m (m.value)}
										<label class="choice">
											<input type="radio" name="poll-method" value={m.value} bind:group={method} />
											{m.label}
										</label>
									{/each}
									{#if method === 'ranked'}
										<p class="small muted hint" in:fold out:fold>
											{METHODS.find((m) => m.value === 'ranked')?.hint}
										</p>
									{/if}
								</fieldset>

								<fieldset>
									<legend class="label">Who sees the results while it is open</legend>
									<label class="choice">
										<input type="radio" name="poll-results" value="voters" bind:group={results} />
										People who have voted
									</label>
									<label class="choice">
										<input type="radio" name="poll-results" value="everyone" bind:group={results} />
										Everyone, before they vote too
									</label>
								</fieldset>
							</div>
						</details>

						<div>
							<label class="label" for="poll-length">Open for</label>
							<select id="poll-length" class="field" bind:value={length}>
								{#each DURATIONS as { label }, i (label)}
									<option value={String(i)}>{label}</option>
								{/each}
								<option value="date">Until a date…</option>
							</select>
						</div>
						{#if length === 'date'}
							<div in:fold out:fold>
								<label class="label" for="poll-until">Closes at</label>
								<input
									id="poll-until"
									class="field"
									type="datetime-local"
									min={soonest}
									aria-invalid={dateBad}
									bind:value={until}
								/>
								{#if dateBad}
									<p class="small bad" in:fold out:fold>That time has already gone.</p>
								{/if}
							</div>
						{/if}

						<BusyButton
							label="Put it up"
							doing="Putting it up"
							done="Up"
							busy={store.sending(sent)}
							ok={store.db.polls.some((p) => p.id === sent)}
							data-kind="primary"
							type="submit"
							disabled={!ready}
						/>
					</form>
				{/if}
			</Compose>
		</div>
	{/if}
</RoomShell>

<style>
	.polls {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.column {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
	}

	.sort {
		display: flex;
		gap: 4px;
		height: var(--cell);
		align-items: start;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.stand-in {
		display: grid;
		gap: 10px;
		padding: 16px 18px;
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.by :global(.by-more) {
		margin-left: auto;
	}

	.aside {
		margin: 0 2px;
	}

	h3 {
		margin-top: 8px;
	}

	.post {
		display: grid;
		gap: 10px;
		padding: 18px 20px;
	}

	.post h2 {
		font-size: 1.5rem;
	}

	.text {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.form {
		padding: 18px;
	}

	form {
		display: grid;
		gap: 14px;
		justify-items: start;
	}

	form > div,
	fieldset {
		width: 100%;
	}

	fieldset {
		display: grid;
		gap: 8px;
		justify-items: start;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0;
	}

	.option {
		display: flex;
		align-items: center;
		gap: 4px;
		width: 100%;
	}

	.option .field {
		flex: 1;
		min-width: 0;
	}

	.x {
		flex: none;
		padding-inline: 8px;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 0.95rem;
		cursor: pointer;
	}

	.choice input {
		margin: 0;
		accent-color: var(--room);
	}

	.bad {
		margin-top: 4px;
		color: var(--danger);
	}

	.yours {
		display: grid;
		gap: 8px;
		margin: 0 2px;
		color: var(--text-secondary);
	}

	.yours .row {
		display: flex;
		gap: 6px;
	}

	.yours .link {
		justify-self: start;
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--danger);
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.danger {
		color: var(--danger);
		border-color: var(--danger-border);
	}

	.danger:hover {
		background: var(--danger-soft);
	}

	/* The less usual settings, folded away, with what they are set to on the fold. */
	.advanced {
		width: 100%;
		border-top: 1px solid var(--border-subtle);
		border-bottom: 1px solid var(--border-subtle);
	}

	.advanced summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		min-height: 44px;
		font-weight: 600;
		cursor: pointer;
		list-style: none;
	}

	.advanced summary::-webkit-details-marker {
		display: none;
	}

	.advanced summary > span:first-child::after {
		display: inline-block;
		margin-left: 6px;
		content: '+';
		color: var(--text-tertiary);
	}

	.advanced[open] summary > span:first-child::after {
		content: '−';
	}

	.advanced summary .mono {
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 500;
	}

	.advanced-body {
		display: grid;
		gap: 14px;
		padding: 4px 0 14px;
	}

	.hint {
		max-width: 36em;
		margin-left: 24px;
	}

	/* Beside an open poll: where else to go. It stays in view down a long poll. */
	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 12px;
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	.side h3,
	.side p {
		margin: 0 0 0 10px;
	}

	.others {
		display: grid;
		gap: 2px;
	}

	.others a {
		display: grid;
		gap: 2px;
		padding: 8px 10px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.others a:hover {
		background: var(--bg-secondary);
	}

	.others .t {
		display: -webkit-box;
		font-size: 0.96rem;
		font-weight: 600;
		line-height: 1.3;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	/* A poll or comment hidden from the member: what its stub says, quietly. */
	.others .t[data-veiled] {
		font-weight: 400;
		color: var(--text-tertiary);
	}

	.post[data-veiled] {
		padding-block: 12px;
		background: transparent;
		border-style: dashed;
	}

	.others :global(.t-pin) {
		margin-right: 5px;
		color: var(--room);
		vertical-align: -1px;
	}

	.side p a {
		display: inline-block;
		padding-block: 6px;
	}

	/* Too narrow for two columns that can both be read: the other polls go under the poll. */
	@container (max-width: 920px) {
		.polls[data-view='poll'] {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		.side {
			position: static;
			max-width: calc(var(--cell) * 18);
			max-height: none;
			margin: 0;
			padding: 0;
			overflow: visible;
		}
	}

	@media (max-width: 760px) {
		.polls {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		.polls[data-view='poll'] {
			gap: 24px;
		}

		/* On the dock: what to show at one end, the button that asks at the other. */
		.sort {
			height: auto;
		}

		.add {
			margin-left: auto;
		}

		.add span {
			white-space: nowrap;
		}

		.post {
			padding: 16px;
		}
	}

	/* The narrowest phones have room for the one word. */
	@media (max-width: 359px) {
		.more {
			display: none;
		}
	}
</style>
