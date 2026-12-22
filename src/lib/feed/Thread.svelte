<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { getThread, notFound } from './appview.ts';
	import { blueskyPost, postHref } from './links.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { decide, signedOutOnly } from './moderation.ts';
	import PostCard from './PostCard.svelte';
	import { posts } from './posts.svelte.ts';
	import type { PostView, ThreadNode, ThreadPost } from './types.ts';

	/**
	 * One post with what it answers above it and the replies to it below,
	 * read from the AppView as the person sees it (their likes, mutes and
	 * blocks) when signed in. Replies go one level deep here; anything deeper
	 * is a press away, on the reply's own page.
	 */
	let { uri }: { uri: string } = $props();

	type Reply = { view: PostView; under: PostView[]; more: number };

	/** How many replies are drawn at first, and how many more each time someone asks. */
	const REPLIES_AT_ONCE = 30;
	let shownReplies = $state(REPLIES_AT_ONCE);

	let phase = $state<'loading' | 'ok' | 'missing' | 'blocked' | 'failed'>('loading');
	let focus = $state<string | null>(null);
	let above = $state<(string | 'gap')[]>([]);
	let below = $state<{ uri: string; under: string[]; more: number }[]>([]);
	/** Replies the person has written to this post, shown first until the AppView has them. */
	let mine = $state<string[]>([]);
	let problem = $state('');

	const signedIn = $derived(account.status === 'in');
	const ready = $derived(account.status !== 'starting');
	const view = (key: string) => posts.views.get(key) ?? null;

	const isPost = (node: ThreadNode | undefined): node is ThreadPost =>
		node?.$type === 'app.bsky.feed.defs#threadViewPost';

	/** Replies in the order Bluesky's app gives them, the author's own first. */
	function order(nodes: ThreadNode[] | undefined, author: string): ThreadPost[] {
		const found = (nodes ?? []).filter(isPost);
		return [
			...found.filter((node) => node.post.author.did === author),
			...found.filter((node) => node.post.author.did !== author)
		];
	}

	/** Goes up with each read, so an answer that comes after a later one was asked for is dropped. */
	let turn = 0;

	async function read(target: string) {
		const at = ++turn;
		if (focus !== target) {
			shownReplies = REPLIES_AT_ONCE;
			focus = null;
			above = [];
			below = [];
			mine = [];
		}
		phase = 'loading';
		problem = '';
		try {
			const node = await posts.asPerson((asker) => getThread(asker, target));
			if (at !== turn) return;
			if (!isPost(node)) {
				phase = 'blocked' in node ? 'blocked' : 'missing';
				return;
			}
			posts.put(node.post);
			focus = node.post.uri;

			const chain: (string | 'gap')[] = [];
			for (let up = node.parent; up; up = isPost(up) ? up.parent : undefined) {
				if (!isPost(up)) {
					chain.unshift('gap');
					break;
				}
				posts.put(up.post);
				chain.unshift(up.post.uri);
			}
			above = chain;

			const author = node.post.author.did;
			below = order(node.replies, author).map((reply) => {
				posts.put(reply.post);
				const under = order(reply.replies, reply.post.author.did);
				for (const one of under.slice(0, 3)) posts.put(one.post);
				return {
					uri: reply.post.uri,
					under: under.slice(0, 3).map((one) => one.post.uri),
					more: Math.max(0, (reply.post.replyCount ?? 0) - Math.min(3, under.length))
				};
			});
			mine = mine.filter((key) => !below.some((reply) => reply.uri === key));
			phase = 'ok';
		} catch (error) {
			if (at !== turn) return;
			phase = notFound(error) ? 'missing' : 'failed';
			problem = error instanceof Error ? error.message : String(error);
		}
	}

	// Read again when the post changes, or when who is looking does.
	$effect(() => {
		if (!ready) return;
		void account.did;
		const target = uri;
		untrack(() => read(target));
	});

	const says = (v: PostView) => decide(v, labelChoices.viewer);
	const visible = (v: PostView | null): v is PostView => !!v && !says(v).hide;

	// A reply to this post, sent from the composer (sent.ts puts its view in `posts`).
	$effect(() =>
		composer.listen((sent) => {
			if (sent.kind !== 'posted' || sent.intent.kind !== 'reply' || !sent.posts.length) return;
			if (sent.intent.uri === focus) mine = [sent.posts[0].uri, ...mine];
		})
	);

	const replies = $derived<Reply[]>(
		below
			.map((reply) => ({
				view: view(reply.uri),
				under: reply.under.map(view).filter(visible),
				more: reply.more
			}))
			.filter((reply): reply is Reply => visible(reply.view) && !says(reply.view).leaveOut)
	);
	const written = $derived(mine.map(view).filter(visible));
	const main = $derived(focus ? view(focus) : null);
</script>

<div class="thread">
	<p class="back">
		<a href={resolve('/feed')}>
			<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
				<path
					d="M10 3 5 8l5 5"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
			The feed
		</a>
	</p>

	{#if phase === 'loading' && !main}
		<div class="card skeleton" aria-busy="true">
			<span class="sr-only">Reading the thread…</span>
		</div>
	{:else if phase === 'missing'}
		<div class="card note">
			<p>
				This post isn’t on Bluesky any more. It may have been deleted, or its account taken down.
			</p>
		</div>
	{:else if phase === 'blocked'}
		<div class="card note">
			<p>This post can’t be shown: there is a block between you and whoever wrote it.</p>
		</div>
	{:else if phase === 'failed' && !main}
		<div class="card note">
			<p>Bluesky didn’t answer just now.</p>
			{#if problem}<p class="small muted mono">{problem}</p>{/if}
			<button class="btn" data-size="small" type="button" onclick={() => read(uri)}>
				Try again
			</button>
		</div>
	{:else if main}
		{#if says(main).hide}
			<div class="card note">
				<p>
					{!signedIn && signedOutOnly(main.author)
						? 'Whoever wrote this asks that their posts be shown only to people who are signed in.'
						: 'This post is hidden by a label Bluesky applies to it, or by a block.'}
				</p>
				<a class="small" href={blueskyPost(main.uri)} target="_blank" rel="noopener noreferrer">
					Open it {client.inApp}
				</a>
			</div>
		{:else}
			{#if above.length}
				<ol class="above" aria-label="What it answers">
					{#each above as key, i (key === 'gap' ? `gap ${i}` : key)}
						{const up = $derived(key === 'gap' ? null : view(key))}
						<li>
							{#if key === 'gap'}
								<p class="gap mono">Earlier in the thread, a post that can’t be shown</p>
							{:else if visible(up)}
								<PostCard view={up} variant="parent" threaded />
							{:else}
								<p class="gap mono">A post that can’t be shown</p>
							{/if}
						</li>
					{/each}
				</ol>
			{/if}

			<PostCard view={main} variant="focus" />

			{#if written.length || replies.length}
				<h2 class="sr-only">Replies</h2>
				<ol class="replies">
					{#each written as reply (reply.uri)}
						<li><PostCard view={reply} variant="reply" /></li>
					{/each}
					{#each replies.slice(0, shownReplies) as reply (reply.view.uri)}
						<li>
							<PostCard view={reply.view} variant="reply" threaded={reply.under.length > 0} />
							{#if reply.under.length}
								<ol class="under">
									{#each reply.under as one (one.uri)}
										<li><PostCard view={one} variant="reply" /></li>
									{/each}
								</ol>
							{/if}
							{#if reply.more > 0}
								<a class="more mono" href={postHref(reply.view.uri)}>
									{reply.more === 1 ? '1 more reply' : `${reply.more} more replies`}
								</a>
							{/if}
						</li>
					{/each}
				</ol>
				{#if replies.length > shownReplies}
					<button
						class="btn"
						data-size="small"
						type="button"
						onclick={() => (shownReplies += REPLIES_AT_ONCE)}
					>
						Show more replies
					</button>
				{/if}
			{:else if phase === 'ok'}
				<p class="none small muted">
					{#if main.replyCount}
						None of its replies can be shown here.
						{#if !signedIn}Some accounts ask that their posts be shown only to people who are signed
							in.{/if}
					{:else}
						No replies yet.
					{/if}
				</p>
			{/if}
		{/if}
	{:else if phase === 'ok' && focus}
		<!-- Deleted while it was open: from here (sent.ts), or found gone when read again. -->
		<div class="card note">
			<p>This post isn’t on Bluesky any more.</p>
		</div>
	{/if}
</div>

<style>
	.thread {
		display: grid;
		gap: 10px;
		max-width: calc(var(--cell) * 18);
	}

	.back a {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		font-size: 0.92rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-decoration: none;
	}

	.back a:hover {
		color: var(--text-primary);
	}

	.above,
	.replies,
	.under {
		display: grid;
		gap: 10px;
	}

	.above {
		gap: 0;
	}

	.above li + li {
		margin-top: -1px;
	}

	.replies {
		margin-top: 6px;
	}

	.under {
		margin: 10px 0 0 28px;
	}

	.gap {
		padding: 8px 16px;
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.more {
		display: inline-block;
		margin: 8px 0 0 28px;
		font-size: calc(0.84rem * var(--mono-scale));
		color: var(--text-secondary);
	}

	.note {
		display: grid;
		gap: 10px;
		justify-items: start;
		padding: 18px 20px;
	}

	.skeleton {
		height: 180px;
		background: var(--bg-secondary);
	}

	.none {
		padding: 8px 4px;
	}
</style>
