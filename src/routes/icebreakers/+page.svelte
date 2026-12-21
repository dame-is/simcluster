<script lang="ts">
	import { tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { handleOf } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { dateOf, dayOf, promptById, rotation, type Turn } from '#lib/data/prompts.ts';
	import { ANSWER_REPLY, QUESTION_TEXT, QUESTIONS_WAITING, store } from '#lib/data/store.svelte.ts';
	import type { Answer, AnswerReply, Author } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { roomById } from '#lib/rooms.ts';
	import { land, landing } from '#lib/talk/landing.svelte.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import { addressed } from '#lib/talk/mentions.ts';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import RichText from '#lib/talk/RichText.svelte';
	import { answerAnchor, answerHref } from '#lib/talk/spots.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold, fresh, moved } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('icebreakers')!;

	// Which question is up on which date, members' questions and all (src/lib/data/prompts.ts).
	const day = $derived(dayOf(clock.now));
	const turns = $derived(rotation(store.db.questions, day));
	const today = $derived(turns.on(day));

	// Today's question, unless the address asks for another.
	const prompt = $derived(
		promptById(page.url.searchParams.get('q') ?? '', store.db.questions) ?? today
	);
	/** The date the question shown comes up, if it has not come up yet. */
	const comes = $derived(turns.waiting.find((turn) => turn.prompt.id === prompt.id)?.day ?? null);
	/** The date it was last up, if it has been. */
	const last = $derived(turns.asked.find((turn) => turn.prompt.id === prompt.id)?.day ?? null);

	/**
	 * What is up on each date from tomorrow to the last that a new question
	 * is waiting for. Adding or taking back a question can still change it.
	 */
	const ahead = $derived.by(() => {
		const end = Math.max(day + 1, turns.waiting.at(-1)?.day ?? 0);
		const waiting = new Set(turns.waiting.map((turn) => turn.prompt.id));
		const out: (Turn & { first: boolean })[] = [];
		for (let d = day + 1; d <= end; d++) {
			const prompt = turns.on(d);
			out.push({ prompt, day: d, first: waiting.has(prompt.id) });
		}
		return out;
	});

	const answers = $derived(
		store.db.answers.filter((answer) => answer.prompt === prompt.id).sort((a, b) => b.at - a.at)
	);
	const mine = $derived(answers.find((answer) => answer.by.id === store.me?.id));

	/** The replies to each answer shown, oldest first, by the answer's id. */
	const repliesTo = $derived.by(() => {
		const out = new Map<string, AnswerReply[]>();
		const shown = new Set(answers.map((answer) => answer.id));
		for (const reply of store.db.answerReplies) {
			if (!shown.has(reply.answer)) continue;
			const list = out.get(reply.answer);
			if (list) list.push(reply);
			else out.set(reply.answer, [reply]);
		}
		return out;
	});
	const tally = $derived.by(() => {
		const out = new Map<string, number>();
		for (const { prompt } of store.db.answers) out.set(prompt, (out.get(prompt) ?? 0) + 1);
		return out;
	});

	const linkTo = (id: string) =>
		id === today.id ? resolve('/icebreakers') : resolve(`/icebreakers?q=${encodeURIComponent(id)}`);

	const DATE = new Intl.DateTimeFormat(undefined, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});
	/** A date, said the short way: "tomorrow", or "Tue 22 Dec". */
	function dayName(d: number): string {
		if (d === day) return 'today';
		if (d === day + 1) return 'tomorrow';
		if (d === day - 1) return 'yesterday';
		return DATE.format(dateOf(d));
	}
	const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

	/* ── Answering ── */

	let draft = $state('');
	let editing = $state(false);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!store.answer(prompt.id, draft)) return;
		draft = '';
		editing = false;
	}

	function edit() {
		draft = mine?.text ?? '';
		editing = true;
	}

	/* ── Replying to an answer ── */

	/**
	 * The reply box that is open, one at a time. It is always under the
	 * answer, since the replies there are one list; `reply` is the reply whose
	 * Reply button opened it, if one did, and `to` whoever is being answered.
	 */
	let replying = $state<{ answer: string; reply: string | null; to: Author } | null>(null);
	/** Words written to an answer and not sent yet, by the answer's id, kept while the page is open. */
	const replyDrafts = new SvelteMap<string, string>();

	/** Open the reply box under an answer, or put it away if the answer's own Reply opened it. */
	function toggleReply(answer: Answer) {
		replying =
			replying?.answer === answer.id && !replying.reply
				? null
				: { answer: answer.id, reply: null, to: answer.by };
	}

	/**
	 * Answer a reply: the box under the answer, with an @mention of whoever
	 * wrote the reply put in, so the list says who is answered and they hear
	 * of it. Pressed again, it puts the box away.
	 */
	function replyToReply(answer: Answer, reply: AnswerReply) {
		if (replying?.answer === answer.id && replying.reply === reply.id) {
			replying = null;
			return;
		}
		replying = { answer: answer.id, reply: reply.id, to: reply.by };
		const handle = reply.by.id === store.me?.id ? null : handleOf(reply.by.id);
		if (handle) replyDrafts.set(answer.id, addressed(replyDrafts.get(answer.id) ?? '', handle));
		// The caret after the mention, also when the box was open already and the Reply pressed took it away.
		void tick().then(() => {
			const field = document.getElementById(`${answerAnchor(answer.id)}-field`);
			if (!(field instanceof HTMLTextAreaElement)) return;
			field.setSelectionRange(field.value.length, field.value.length);
			field.focus();
		});
	}

	function sendReply(event: SubmitEvent, answer: string) {
		event.preventDefault();
		const id = store.replyToAnswer(answer, replyDrafts.get(answer) ?? '');
		if (!id) return;
		replyDrafts.delete(answer);
		replying = null;
	}

	/** Who to list first when someone types @ under an answer: whoever wrote it, then whoever replied. */
	function firstFor(answer: { id: string; by: { id: string } }): string[] {
		const people = [answer.by.id, ...(repliesTo.get(answer.id) ?? []).map((r) => r.by.id)];
		return [...new Set(people)];
	}

	/* ── A link to one answer (#answer-…), as Copy link and the notifications give ── */

	const target = $derived.by(() => {
		let hash = page.url.hash.slice(1);
		try {
			hash = decodeURIComponent(hash);
		} catch {
			// Not percent-encoded, then.
		}
		if (!hash.startsWith('answer-')) return null;
		return answers.find((answer) => answerAnchor(answer.id) === hash)?.id ?? null;
	});
	/** The answer and the press last landed on, so an answer is brought into view once for each. */
	let reached = '';

	// Brought into view and lit: on arriving, once the rooms are read, and each time a link to it is pressed.
	$effect(() => {
		const id = target;
		const key = `${id} ${landing.n}`;
		if (!id || key === reached) return;
		reached = key;
		void tick().then(() => {
			const node = document.getElementById(answerAnchor(id));
			if (node) void land(node);
		});
	});

	/* ── Adding a question ── */

	let question = $state('');
	let sent = $state<string | null>(null);
	const ownWaiting = $derived(
		turns.waiting.filter((turn) => !!store.me && turn.prompt.by?.id === store.me.id).length
	);
	const full = $derived(ownWaiting >= QUESTIONS_WAITING);

	function add(event: SubmitEvent) {
		event.preventDefault();
		const id = store.addQuestion(question);
		if (!id) return;
		sent = id;
		question = '';
	}

	/** Take back one of your own questions before it comes up. Its words go back in the box, if that is empty. */
	function takeBack(turn: Turn) {
		store.removeQuestion(turn.prompt.id);
		if (!question.trim()) question = turn.prompt.text;
	}
</script>

<RoomShell {room}>
	{#snippet bones()}
		<div class="ice">
			<section>
				<div class="card question">
					<p class="when mono"><i class="bone" style:--bone-w="11em"></i></p>
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2>
						<i class="bone" style:--bone-w="92%"></i>
						<i class="bone" style:--bone-w="54%"></i>
					</h2>
					<div class="form">
						<span class="label"><i class="bone" style:--bone-w="13em"></i></span>
						<i class="bone" data-shape="block" style:--bone-h="88px"></i>
						<i class="bone" data-shape="block" style:--bone-w="6em"></i>
					</div>
				</div>
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="6em"></i></h3>
				<ul class="answers">
					{#each [[94, 38], [66], [88, 71]] as lines, i (i)}
						<li class="card">
							<div class="by">
								<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
								<i class="bone" style:--bone-w="{[11, 9, 13][i]}em"></i>
							</div>
							<div>
								{#each lines as w (w)}
									<i class="bone" style:--bone-w="{w}%"></i>
								{/each}
							</div>
						</li>
					{/each}
				</ul>
			</section>
			<aside>
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="9em"></i></h3>
				<ol class="all">
					{#each [82, 64, 91, 55, 73, 68, 86, 47] as w (w)}
						<li>
							<span class="q"><i class="bone" style:--bone-w="{w}%"></i></span>
						</li>
					{/each}
				</ol>
			</aside>
		</div>
	{/snippet}

	<div class="ice">
		<section>
			<div class="card question">
				<p class="when mono">
					{#if prompt.id === today.id}
						Today’s question
					{:else if comes !== null}
						Comes up {dayName(comes)}
					{:else if last !== null}
						Last up {dayName(last)}
					{:else}
						An earlier question
					{/if}
				</p>
				<h2 class="display">{prompt.text}</h2>
				{#if prompt.by}
					<p class="from small">
						<Disc author={prompt.by} size={20} /> A question from {prompt.by.name}
					</p>
				{/if}

				{#if comes !== null}
					<p class="small muted">It can be answered once it comes up.</p>
				{:else if mine && !editing}
					<p class="small muted">
						You answered this.
						<button class="link" type="button" onclick={edit}>Change your answer</button>
					</p>
				{:else if store.me}
					<form onsubmit={submit}>
						<label class="label" for="ice-answer">Your answer, as {store.me.name}</label>
						<textarea
							id="ice-answer"
							class="field"
							rows="3"
							maxlength="600"
							bind:value={draft}
							required></textarea>
						<div class="actions">
							<button class="btn" data-kind="primary" type="submit" disabled={!draft.trim()}>
								{mine ? 'Save answer' : 'Answer'}
							</button>
							{#if editing}
								<button
									class="btn"
									data-kind="quiet"
									type="button"
									onclick={() => (editing = false)}
								>
									Cancel
								</button>
							{/if}
						</div>
					</form>
				{/if}
			</div>

			<!-- An answer that turns up while the question is open comes in at the top, where the others
			     part for it, and is tinted for a moment, and the count rolls up to take it in. The list
			     is there before the first answer is, so that one does it too. Another question starts
			     both again, so its answers are not new and its count is not a change. -->
			{#key prompt.id}
				{#if answers.length}
					<h3><Roll value={answers.length} /> {answers.length === 1 ? 'answer' : 'answers'}</h3>
				{/if}
				<ul class="answers" style:display={answers.length ? undefined : 'none'}>
					{#each answers as answer, i (answer.id)}
						{const anchor = $derived(answerAnchor(answer.id))}
						{const who = $derived(`the answer from ${answer.by.name}`)}
						{const replies = $derived(repliesTo.get(answer.id) ?? [])}
						{const draft = $derived(replyDrafts.get(answer.id) ?? '')}
						<li
							class="card answer"
							id={anchor}
							data-target={target === answer.id || undefined}
							animate:moved={{ i }}
							in:fresh={{ parted: true }}
						>
							<div class="by">
								<Disc author={answer.by} size={26} peek /><Byline by={answer.by} at={answer.at} />
								<ModMenu
									class="by-more"
									collection={COLLECTIONS.answer}
									id={answer.id}
									by={answer.by}
									what="this answer"
									link={answerHref(prompt.id, answer.id)}
								/>
							</div>
							<p>{answer.text}</p>
							<Reactions on="answer" id={answer.id} what={who} add={false} />
							{#if store.me}
								<div class="acts">
									<button
										class="act"
										type="button"
										aria-expanded={replying?.answer === answer.id && !replying.reply}
										onclick={() => toggleReply(answer)}
									>
										<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
											<path
												d="M6.5 4 3 7.5 6.5 11M3.5 7.5h6a3.5 3.5 0 0 1 3.5 3.5v1"
												fill="none"
												stroke="currentColor"
												stroke-width="1.5"
											/>
										</svg>
										Reply<span class="sr-only"> to {answer.by.name}</span>
									</button>
									{#if !store.sending(answer.id)}
										<ReactButton on="answer" id={answer.id} what={who} label />
									{/if}
								</div>
							{/if}

							<!-- Always there, even empty, so the first reply to come in is tinted like the rest. -->
							<ol
								class="replies"
								aria-label="Replies to {who}"
								style:display={replies.length ? undefined : 'none'}
							>
								{#each replies as reply (reply.id)}
									{const whose = $derived(`the reply from ${reply.by.name}`)}
									{const veil = $derived(hidden.veilOf(reply))}
									{#if veil}
										<li class="reply" data-veiled in:fresh>
											<Veiled {veil} what="reply" ids={[reply.id]} />
										</li>
									{:else}
										<li class="reply" in:fresh>
											<div class="by">
												<Disc author={reply.by} size={22} peek /><Byline
													by={reply.by}
													at={reply.at}
												/>
												<ModMenu
													class="by-more"
													collection={COLLECTIONS.reply}
													id={reply.id}
													by={reply.by}
													what="this reply"
												/>
											</div>
											<RichText text={reply.body} />
											<Reactions on="reply" id={reply.id} what={whose} add={false} />
											{#if store.me}
												<!-- Reply and React, as under the answer. A reply here doesn't nest: Reply
												     opens the answer's box, with a mention of whoever wrote this one. -->
												<div class="acts">
													<button
														class="act"
														type="button"
														aria-expanded={replying?.answer === answer.id &&
															replying.reply === reply.id}
														onclick={() => replyToReply(answer, reply)}
													>
														<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
															<path
																d="M6.5 4 3 7.5 6.5 11M3.5 7.5h6a3.5 3.5 0 0 1 3.5 3.5v1"
																fill="none"
																stroke="currentColor"
																stroke-width="1.5"
															/>
														</svg>
														Reply<span class="sr-only"> to {reply.by.name}</span>
													</button>
													{#if !store.sending(reply.id)}
														<ReactButton on="reply" id={reply.id} what={whose} label />
													{/if}
												</div>
											{/if}
										</li>
									{/if}
								{/each}
							</ol>

							{#if store.me && replying?.answer === answer.id}
								<form
									class="reply-form"
									id="{anchor}-reply"
									onsubmit={(event) => sendReply(event, answer.id)}
									in:fold
								>
									<label class="label" for="{anchor}-field">
										{replying.to.id === store.me.id
											? `Your reply, as ${store.me.name}`
											: `Reply to ${replying.to.name} as ${store.me.name}`}
									</label>
									<MentionField
										id="{anchor}-field"
										rows={2}
										maxlength={ANSWER_REPLY}
										focus
										required
										first={firstFor(answer)}
										bind:value={() => draft, (v) => replyDrafts.set(answer.id, v)}
										oncancel={() => (replying = null)}
									/>
									<div class="actions">
										<button
											class="btn"
											data-kind="primary"
											data-size="small"
											type="submit"
											disabled={!draft.trim()}
										>
											Post reply
										</button>
										<button
											class="btn"
											data-kind="quiet"
											data-size="small"
											type="button"
											onclick={() => (replying = null)}
										>
											Cancel
										</button>
									</div>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/key}
			{#if !answers.length && comes === null}
				<p class="muted">Nobody has answered this one yet. Go first.</p>
			{/if}
		</section>

		<aside>
			<section class="coming" aria-labelledby="ice-coming">
				<h3 id="ice-coming">Coming up</h3>
				<ol class="next">
					{#each ahead as turn (turn.day)}
						<li>
							<span class="d mono">{capital(dayName(turn.day))}</span>
							<span class="q">{turn.prompt.text}</span>
							{#if !turn.first}
								<span class="small muted">Asked before</span>
							{:else if store.me && turn.prompt.by?.id === store.me.id}
								<span class="small muted">
									New, from you ·
									<button class="link" type="button" onclick={() => takeBack(turn)}>
										Take it back
									</button>
								</span>
							{:else if turn.prompt.by}
								<span class="small muted">New, from {turn.prompt.by.name}</span>
							{/if}
						</li>
					{/each}
				</ol>
				{#if !turns.waiting.length}
					<p class="small muted">
						No new questions are waiting, so the ones already asked keep going round.
					</p>
				{/if}

				{#if store.me}
					<form class="card add" onsubmit={add}>
						<label class="label" for="ice-question">Add a question</label>
						<textarea
							id="ice-question"
							class="field"
							rows="2"
							maxlength={QUESTION_TEXT}
							placeholder="What would you ask everyone?"
							bind:value={question}
							disabled={full}
							required></textarea>
						<BusyButton
							label="Add it"
							doing="Adding"
							done="Added"
							busy={store.sending(sent)}
							ok={store.db.questions.some((q) => q.id === sent)}
							data-kind="primary"
							data-size="small"
							type="submit"
							disabled={full || !question.trim()}
						/>
						{#if full}
							<p class="small muted" in:fold>
								You have {QUESTIONS_WAITING} waiting, as many as one person can. You can add another once
								one of them has come up.
							</p>
						{:else}
							<p class="small muted">
								New questions come up in the order they were added, one a day, and then go round
								with the rest. You can take yours back until it comes up.
							</p>
						{/if}
					</form>
				{/if}
			</section>

			<h3>All the questions</h3>
			<ol class="all">
				{#each turns.asked as turn (turn.prompt.id)}
					{const p = $derived(turn.prompt)}
					<li>
						<a href={linkTo(p.id)} aria-current={p.id === prompt.id ? 'true' : undefined}>
							<span>
								{p.text}
								{#if p.by}<span class="who">from {p.by.name}</span>{/if}
							</span>
							<span class="n mono">
								{#if tally.get(p.id)}<Roll value={tally.get(p.id) ?? 0} />{/if}
							</span>
						</a>
					</li>
				{/each}
			</ol>
			<p class="small muted">
				The latest first. Each day the one that has gone longest comes up again, unless a new one is
				waiting.
			</p>
		</aside>
	</div>
</RoomShell>

<style>
	.ice {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	section,
	aside {
		display: grid;
		gap: 12px;
	}

	.question {
		display: grid;
		gap: 14px;
		padding: 24px;
		border-color: color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		background: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
	}

	.when {
		font-weight: 600;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	h2 {
		font-size: clamp(1.5rem, 3cqw, 2.1rem);
	}

	form,
	.form {
		display: grid;
		gap: 10px;
	}

	.form .label {
		margin: 0;
	}

	.actions {
		display: flex;
		gap: 8px;
	}

	.link {
		padding: 0;
		font-weight: 600;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	h3 {
		margin-top: 8px;
	}

	aside h3 {
		margin: 0 0 0 10px;
	}

	aside > p {
		margin-left: 10px;
	}

	.answers {
		display: grid;
		gap: 8px;
	}

	.answers .card {
		display: grid;
		gap: 8px;
		padding: 14px 18px;
		scroll-margin-block: calc(var(--room-top, 0px) + 24px) 24px;
	}

	.answers p {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	/* The answer the address points to. */
	.answer[data-target] {
		border-color: var(--room);
		box-shadow: 0 0 0 1px var(--room);
	}

	/* Reply and React, under the answer, as the forum's are under a reply. */
	.acts {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: -2px 0 -4px -8px;
	}

	.act {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		padding: 0 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.act:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.act[aria-expanded='true'] {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	/* The replies to an answer: one list, a step in, with a line down the side. */
	.replies {
		display: grid;
		gap: 12px;
		margin-top: 4px;
		padding: 2px 0 2px 14px;
		border-left: 2px solid var(--border-medium);
	}

	.reply {
		display: grid;
		gap: 4px;
	}

	.reply :global(p) {
		overflow-wrap: anywhere;
	}

	.reply-form {
		margin-top: 4px;
	}

	.reply-form .label {
		margin: 0;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.by :global(.by-more) {
		margin-left: auto;
	}

	.all {
		display: grid;
		gap: 2px;
	}

	.all a,
	.all .q {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 10px;
		padding: 8px 10px;
		font-size: 0.94rem;
		line-height: 1.35;
		color: var(--text-secondary);
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.all a:hover {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	.all a[aria-current] {
		font-weight: 600;
		color: var(--text-primary);
		background: var(--accent-soft);
	}

	.n {
		color: var(--text-tertiary);
	}

	.who {
		display: block;
		font-size: 0.84rem;
		font-weight: 400;
		color: var(--text-tertiary);
	}

	.from {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: -6px;
		color: var(--text-secondary);
	}

	.coming {
		display: grid;
		gap: 10px;
		margin-bottom: 12px;
	}

	.coming > p {
		margin-left: 10px;
	}

	.next {
		display: grid;
		gap: 2px;
	}

	.next li {
		display: grid;
		gap: 2px;
		padding: 8px 10px;
		font-size: 0.94rem;
		line-height: 1.35;
		border-radius: var(--radius-control);
	}

	.next .d {
		font-size: 0.8rem;
		font-weight: 600;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.next .q {
		overflow-wrap: anywhere;
	}

	.add {
		display: grid;
		gap: 8px;
		padding: 14px;
	}

	.add .label {
		margin: 0;
	}

	.add :global(.btn) {
		justify-self: start;
	}

	@media (max-width: 760px) {
		.ice {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}
	}
</style>
