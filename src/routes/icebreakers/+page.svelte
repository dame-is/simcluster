<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { dateOf, dayOf, promptById, rotation, type Turn } from '#lib/data/prompts.ts';
	import { ANSWER_REPLY, QUESTION_TEXT, QUESTIONS_WAITING, store } from '#lib/data/store.svelte.ts';
	import type { AnswerReply } from '#lib/data/types.ts';
	import ReplyTree from '#lib/forum/ReplyTree.svelte';
	import { anchorOf, idOfAnchor, pathTo, replyTree, type TreeNode } from '#lib/forum/tree.ts';
	import { icebreakersUi as ui } from '#lib/forum/ui.svelte.ts';
	import { unsent } from '#lib/forum/unsent.svelte.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { roomById } from '#lib/rooms.ts';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import { land, landing } from '#lib/talk/landing.svelte.ts';
	import { overBy } from '#lib/talk/length.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import { answerAnchor, answerHref, answerReplyHref } from '#lib/talk/spots.ts';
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
	/** Each answer's replies, each under the one it answers (src/lib/forum/tree.ts). */
	const trees = $derived(
		new Map([...repliesTo].map(([answer, replies]) => [answer, replyTree(replies)] as const))
	);
	const NONE: TreeNode[] = [];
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

	const answerDraft = $derived(unsent.answers.get(prompt.id) ?? '');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const question = prompt.id;
		const words = answerDraft;
		const changing = unsent.changing === question;
		const id = store.answer(question, words);
		if (!id) return;
		store.ifRefused(id, () => unsent.giveBackAnswer(question, words, changing));
		unsent.answers.delete(question);
		if (changing) unsent.changing = null;
	}

	function edit() {
		if (!answerDraft && mine) unsent.answers.set(prompt.id, mine.text);
		unsent.changing = prompt.id;
	}

	function cancel() {
		unsent.answers.delete(prompt.id);
		unsent.changing = null;
	}

	/* ── Replying ── */

	/*
	 * One reply box is open at a time (`ui.answering`: the answer's id or the
	 * reply's), and what is written and not sent is kept by what it answers,
	 * for the visit.
	 */

	function sendReply(event: SubmitEvent, answer: string) {
		event.preventDefault();
		const words = ui.drafts.get(answer) ?? '';
		if (overBy(words, ANSWER_REPLY)) return;
		const id = store.replyToAnswer(answer, words);
		if (!id) return;
		store.ifRefused(id, () => ui.giveBack(answer, words));
		ui.drafts.delete(answer);
		ui.answering = null;
	}

	/** Who to list first when someone types @ under an answer: whoever wrote it, then whoever replied. */
	function firstFor(answer: { id: string; by: { id: string } }): string[] {
		const people = [answer.by.id, ...(repliesTo.get(answer.id) ?? []).map((r) => r.by.id)];
		return [...new Set(people)];
	}

	/* ── A link to one answer (#answer-…) or a reply under it (#reply-…), as Copy link and the notifications give ── */

	const hash = $derived.by(() => {
		const raw = page.url.hash.slice(1);
		try {
			return decodeURIComponent(raw);
		} catch {
			return raw; // Not percent-encoded, then.
		}
	});
	const target = $derived(
		hash.startsWith('answer-')
			? (answers.find((answer) => answerAnchor(answer.id) === hash)?.id ?? null)
			: null
	);
	/** The reply the address points to, and the answer it is under. */
	const replyTarget = $derived.by(() => {
		if (!hash.startsWith('reply-')) return null;
		for (const [answer, tree] of trees) {
			const id = idOfAnchor(tree, hash);
			if (id) return { answer, id };
		}
		return null;
	});
	/** What was last landed on, and on which press, so each is brought into view once. */
	let reached = '';

	// Brought into view and lit: on arriving, once the rooms are read, and each time a link to it
	// is pressed. For a reply, what it is under is opened first.
	$effect(() => {
		const to = replyTarget;
		const id = to?.id ?? target;
		const key = `${prompt.id} ${id} ${landing.n}`;
		if (!id || key === reached) return;
		reached = key;
		if (to) {
			untrack(() => {
				for (const above of pathTo(trees.get(to.answer) ?? NONE, to.id) ?? []) {
					ui.collapsed.delete(above);
				}
				ui.collapsed.delete(to.id);
			});
		}
		void tick().then(() => {
			const node = document.getElementById(to ? anchorOf(id) : answerAnchor(id));
			// A reply lands on its own line, not on the replies under it.
			const spot = (to && node?.querySelector<HTMLElement>(':scope > [data-land]')) || node;
			if (spot) void land(spot);
		});
	});

	/* ── Adding a question ── */

	let sent = $state<string | null>(null);
	const ownWaiting = $derived(
		turns.waiting.filter((turn) => !!store.me && turn.prompt.by?.id === store.me.id).length
	);
	const full = $derived(ownWaiting >= QUESTIONS_WAITING);

	function add(event: SubmitEvent) {
		event.preventDefault();
		const words = unsent.question;
		const id = store.addQuestion(words);
		if (!id) return;
		store.ifRefused(id, () => unsent.giveBackQuestion(words));
		sent = id;
		unsent.question = '';
	}

	let adding = $state<HTMLFormElement>();
	let asking = $state<HTMLTextAreaElement>();

	/**
	 * From today's question to the form for adding one, which is further down
	 * the page. The chat over the room would cover it, so that is put away;
	 * what is half written there is kept.
	 */
	function suggest() {
		talk.hide();
		asking?.focus({ preventScroll: true });
		if (adding) void land(adding);
	}

	/** Take back one of your own questions before it comes up. Its words go back in the box, if that is empty. */
	function takeBack(turn: Turn) {
		store.removeQuestion(turn.prompt.id);
		unsent.giveBackQuestion(turn.prompt.text);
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
						<ModMenu
							collection={COLLECTIONS.question}
							id={prompt.id}
							by={prompt.by}
							what="this question"
							link={linkTo(prompt.id)}
						/>
					</p>
				{/if}

				{#if comes !== null}
					<p class="small muted">It can be answered once it comes up.</p>
				{:else if mine && unsent.changing !== prompt.id}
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
							bind:value={() => answerDraft, (v) => unsent.answers.set(prompt.id, v)}
							required></textarea>
						<div class="actions">
							<button class="btn" data-kind="primary" type="submit" disabled={!answerDraft.trim()}>
								{mine ? 'Save answer' : 'Answer'}
							</button>
							{#if unsent.changing === prompt.id}
								<button class="btn" data-kind="quiet" type="button" onclick={cancel}>
									Cancel
								</button>
							{/if}
						</div>
					</form>
				{/if}
				{#if store.me}
					<p class="small muted">
						Have one of your own to ask?
						<button class="link" type="button" onclick={suggest}>Suggest a question</button>
					</p>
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
						{const tree = $derived(trees.get(answer.id) ?? NONE)}
						{const draft = $derived(ui.drafts.get(answer.id) ?? '')}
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
										aria-expanded={ui.answering === answer.id}
										onclick={() => ui.answer(answer.id)}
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
							<div
								class="replies"
								role="group"
								aria-label="Replies to {who}"
								style:display={tree.length ? undefined : 'none'}
							>
								<ReplyTree
									nodes={tree}
									post={(body, parent) => store.replyToAnswer(answer.id, body, parent)}
									link={(id) => answerReplyHref(prompt.id, id)}
									{ui}
									first={firstFor(answer)}
									target={replyTarget?.id ?? null}
									compact
									maxlength={ANSWER_REPLY}
								/>
							</div>

							{#if store.me && ui.answering === answer.id}
								<form
									class="reply-form"
									id="{anchor}-reply"
									onsubmit={(event) => sendReply(event, answer.id)}
									in:fold
								>
									<label class="label" for="{anchor}-field">
										Reply to {answer.by.name} as {store.me.name}
									</label>
									<MentionField
										id="{anchor}-field"
										rows={2}
										limit={ANSWER_REPLY}
										focus={ui.pressed}
										required
										first={firstFor(answer)}
										bind:value={() => draft, (v) => ui.drafts.set(answer.id, v)}
										oncancel={() => ui.answer(null)}
									/>
									<div class="actions">
										<button
											class="btn"
											data-kind="primary"
											data-size="small"
											type="submit"
											disabled={!draft.trim() || overBy(draft, ANSWER_REPLY) > 0}
										>
											Post reply
										</button>
										<button
											class="btn"
											data-kind="quiet"
											data-size="small"
											type="button"
											onclick={() => ui.answer(null)}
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
					<form class="card add" bind:this={adding} onsubmit={add}>
						<label class="label" for="ice-question">Add a question</label>
						<textarea
							id="ice-question"
							class="field"
							rows="2"
							maxlength={QUESTION_TEXT}
							placeholder="What would you ask everyone?"
							bind:this={asking}
							bind:value={unsent.question}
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
							disabled={full || !unsent.question.trim()}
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

	.replies {
		margin-top: 4px;
		padding: 2px 0 2px 14px;
		border-left: 2px solid var(--border-medium);
	}

	.replies :global(p) {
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
