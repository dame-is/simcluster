<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { promptById, promptOfDay, PROMPTS } from '#lib/data/prompts.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, moved } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('icebreakers')!;

	// Today's question, unless the address asks for another.
	const today = $derived(promptOfDay(clock.now));
	const prompt = $derived(promptById(page.url.searchParams.get('q') ?? '') ?? today);
	const answers = $derived(
		store.db.answers.filter((answer) => answer.prompt === prompt.id).sort((a, b) => b.at - a.at)
	);
	const mine = $derived(answers.find((answer) => answer.by.id === store.me?.id));
	const tally = $derived(
		Object.fromEntries(
			PROMPTS.map((p) => [p.id, store.db.answers.filter((answer) => answer.prompt === p.id).length])
		)
	);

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
					{prompt.id === today.id ? "Today's question" : 'An earlier question'}
				</p>
				<h2 class="display">{prompt.text}</h2>

				{#if mine && !editing}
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
						<li class="card" animate:moved={{ i }} in:fresh={{ parted: true }}>
							<div class="by">
								<Disc author={answer.by} size={26} /><Byline by={answer.by} at={answer.at} />
							</div>
							<p>{answer.text}</p>
						</li>
					{/each}
				</ul>
			{/key}
			{#if !answers.length}
				<p class="muted">Nobody has answered this one yet. Go first.</p>
			{/if}
		</section>

		<aside>
			<h3>All the questions</h3>
			<ol class="all">
				{#each PROMPTS as p (p.id)}
					<li>
						<a
							href={resolve(`/icebreakers?q=${p.id}`)}
							aria-current={p.id === prompt.id ? 'true' : undefined}
						>
							<span>{p.text}</span>
							<span class="n mono">
								{#if tally[p.id]}<Roll value={tally[p.id]} />{/if}
							</span>
						</a>
					</li>
				{/each}
			</ol>
			<p class="small muted">A new question comes up each day, and they go round again.</p>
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
	}

	.answers p {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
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

	@media (max-width: 760px) {
		.ice {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}
	}
</style>
