<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import NameForm from '#lib/ui/NameForm.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('forum')!;

	// The thread that is open is in the address, so a thread can be linked to.
	const openId = $derived(page.url.searchParams.get('thread'));
	const open = $derived(store.db.threads.find((thread) => thread.id === openId) ?? null);
	const replies = $derived(
		open
			? store.db.replies.filter((reply) => reply.thread === open.id).sort((a, b) => a.at - b.at)
			: []
	);

	// Threads by what happened last in them, newest first.
	const threads = $derived(
		store.db.threads
			.map((thread) => {
				const theirs = store.db.replies.filter((reply) => reply.thread === thread.id);
				return {
					thread,
					replies: theirs.length,
					last: Math.max(thread.at, ...theirs.map((reply) => reply.at))
				};
			})
			.sort((a, b) => b.last - a.last)
	);

	const linkTo = (id: string) => resolve(`/forum?thread=${encodeURIComponent(id)}`);

	let title = $state('');
	let body = $state('');
	let answer = $state('');

	function start(event: SubmitEvent) {
		event.preventDefault();
		const thread = store.startThread(title, body);
		if (!thread) return;
		title = body = '';
		goto(linkTo(thread.id));
	}

	function reply(event: SubmitEvent) {
		event.preventDefault();
		if (open && store.reply(open.id, answer)) answer = '';
	}
</script>

<RoomShell {room} title={open ? open.title : room.name}>
	{#if openId}
		<div class="thread">
			<a class="up" href={resolve('/forum')}>All threads</a>
			{#if open}
				<article class="card post" data-first>
					<h2 class="display">{open.title}</h2>
					<div class="by">
						<Disc author={open.by} size={26} /><Byline by={open.by} at={open.at} />
					</div>
					<p class="text">{open.body}</p>
				</article>

				<h3>{count(replies.length, 'reply', 'replies')}</h3>
				{#each replies as r (r.id)}
					<article class="card post">
						<div class="by"><Disc author={r.by} size={26} /><Byline by={r.by} at={r.at} /></div>
						<p class="text">{r.body}</p>
					</article>
				{/each}

				<div class="card form">
					{#if store.me}
						<form onsubmit={reply}>
							<label class="label" for="forum-reply">Reply as {store.me.name}</label>
							<textarea
								id="forum-reply"
								class="field"
								rows="4"
								maxlength="4000"
								bind:value={answer}
								required></textarea>
							<button class="btn" data-kind="primary" type="submit" disabled={!answer.trim()}>
								Post reply
							</button>
						</form>
					{:else}
						<NameForm label="Pick a name to reply" />
					{/if}
				</div>
			{:else}
				<div class="card post">
					<h2>That thread is not here</h2>
					<p class="muted">
						Threads are saved in the browser they were written in for now, so a link to one only
						works there.
					</p>
				</div>
			{/if}
		</div>
	{:else}
		<div class="forum">
			<section aria-label="Threads">
				<ul class="list">
					{#each threads as { thread, replies: n, last } (thread.id)}
						<li class="card">
							<a href={linkTo(thread.id)}>
								<span class="t">{thread.title}</span>
								<span class="meta">
									<Byline by={thread.by} at={last} />
									<span class="pill">{count(n, 'reply', 'replies')}</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>

			<aside class="card form">
				<h2>Start a thread</h2>
				{#if store.me}
					<form onsubmit={start}>
						<div>
							<label class="label" for="forum-title">Title</label>
							<input id="forum-title" class="field" maxlength="140" bind:value={title} required />
						</div>
						<div>
							<label class="label" for="forum-body">What is on your mind?</label>
							<textarea
								id="forum-body"
								class="field"
								rows="6"
								maxlength="4000"
								bind:value={body}
								required></textarea>
						</div>
						<button
							class="btn"
							data-kind="primary"
							type="submit"
							disabled={!title.trim() || !body.trim()}
						>
							Post thread
						</button>
					</form>
				{:else}
					<NameForm label="Pick a name to post" />
				{/if}
			</aside>
		</div>
	{/if}
</RoomShell>

<style>
	.forum {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.list a {
		display: grid;
		gap: 6px;
		padding: 14px 18px;
		color: inherit;
		text-decoration: none;
		border-radius: inherit;
	}

	.list .card:hover {
		border-color: var(--room);
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
	}

	.form {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	.form h2 {
		font-size: 1.14rem;
	}

	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	form > div {
		width: 100%;
	}

	.thread {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
	}

	.up {
		justify-self: start;
		font-size: 0.9rem;
		font-weight: 600;
	}

	.post {
		display: grid;
		gap: 10px;
		padding: 18px 20px;
	}

	.post[data-first] {
		border-color: var(--room);
	}

	.post h2 {
		font-size: 1.5rem;
		overflow-wrap: anywhere;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.text {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	h3 {
		margin-top: 8px;
	}

	@media (max-width: 760px) {
		.forum {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
