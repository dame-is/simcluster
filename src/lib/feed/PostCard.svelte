<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { communityColor } from '#lib/directory/load.ts';
	import { TIER_NAME } from '#lib/directory/members.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { feed } from './feed.svelte.ts';
	import { postHref } from './links.ts';
	import { decide } from './moderation.ts';
	import PostActions from './PostActions.svelte';
	import PostEmbed from './PostEmbed.svelte';
	import PostText from './PostText.svelte';
	import ReplyBox from './ReplyBox.svelte';
	import type { PostView } from './types.ts';

	/**
	 * One post: who wrote it and when, its words and what it carries, and
	 * what can be done to it. Someone in the cluster has their picture ringed
	 * in their community's ink, the one the Map draws them in.
	 *
	 * `feed` is a post in the timeline, which opens its thread when pressed.
	 * `focus` is the post a thread page is about, larger, with its full date.
	 * `reply` is a reply under it. `parent` is a post shown above a reply for
	 * context, short and without its buttons.
	 */
	let {
		view,
		variant = 'feed',
		context,
		threaded = false,
		onreplied
	}: {
		view: PostView;
		variant?: 'feed' | 'focus' | 'reply' | 'parent';
		/** A line above the post: who reposted it, say. */
		context?: import('svelte').Snippet;
		/** Whether a line runs down from its picture to the post under it (a reply's parent). */
		threaded?: boolean;
		onreplied?: (reply: PostView) => void;
	} = $props();

	let replying = $state(false);
	let lifted = $state(false);

	const author = $derived(view.author);
	const member = $derived(feed.member(author.did));
	const name = $derived(author.displayName?.trim() || author.handle);
	const at = $derived(Date.parse(view.record.createdAt) || Date.parse(view.indexedAt) || 0);
	const says = $derived(decide(view, account.status === 'in'));
	const home = $derived(
		member ? resolve('/directory/[account]', { account: member.slug }) : client.profile(author.did)
	);
	const ring = $derived(
		member && feed.directory ? communityColor(feed.directory, member.community) : undefined
	);
	const full = $derived(
		new Date(at).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short'
		})
	);

	/** Pressing the post (not a link or a button in it, and not to select its words) opens its thread. */
	function open(event: MouseEvent) {
		if (variant === 'focus') return;
		const target = event.target as HTMLElement;
		if (target.closest('a, button, textarea, input, video, label, [popover], form')) return;
		if (window.getSelection()?.toString()) return;
		goto(postHref(view.uri));
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
	class="post"
	data-variant={variant}
	data-threaded={threaded || undefined}
	style:--ring={ring}
	onclick={open}
>
	{#if context}<div class="context mono">{@render context()}</div>{/if}
	<div class="body">
		<a
			class="face"
			href={home}
			tabindex="-1"
			aria-hidden="true"
			data-ringed={ring ? '' : undefined}
		>
			<Avatar
				did={author.did}
				{name}
				src={author.avatar}
				size={variant === 'parent' ? 32 : variant === 'focus' ? 48 : 42}
			/>
		</a>
		<div class="main">
			<header class="by">
				<a class="name" href={home}>{name}</a>
				<span class="handle mono">@{author.handle}</span>
				{#if member}
					<span class="where mono" title="{TIER_NAME[member.tier]}, community {member.community}">
						<i class="tier" data-tier={member.tier} aria-hidden="true"></i>
						{#if member.community}<span class="letter">{member.community}</span>{/if}
						<span class="sr-only">{TIER_NAME[member.tier]}, community {member.community}</span>
					</span>
				{/if}
				{#if variant !== 'focus'}
					<a class="time mono" href={postHref(view.uri)} title={full}>
						<time datetime={new Date(at).toISOString()}>{timeAgo(at, clock.now)}</time>
					</a>
				{/if}
			</header>

			{#if says.cover && !lifted}
				<div class="covered">
					<span class="mono">{says.cover}</span>
					<button class="btn" data-size="small" type="button" onclick={() => (lifted = true)}>
						Show
					</button>
				</div>
			{:else}
				{#if view.record.text}
					<p class="text"><PostText text={view.record.text} facets={view.record.facets} /></p>
				{/if}
				{#if view.embed && variant !== 'parent'}
					<PostEmbed embed={view.embed} cover={says.media} canShow={says.canShowMedia} />
				{:else if view.embed}
					<p class="carries mono">
						With {view.embed.$type.includes('record') ? 'a quote' : 'media'}
					</p>
				{/if}
			{/if}

			{#if variant === 'focus'}
				<p class="when mono">
					<time datetime={new Date(at).toISOString()}>{full}</time>
				</p>
			{/if}

			{#if variant !== 'parent'}
				<PostActions {view} {replying} onreply={() => (replying = !replying)} />
				{#if replying}
					<ReplyBox
						parent={view}
						oncancel={() => (replying = false)}
						onsent={(reply) => {
							replying = false;
							onreplied?.(reply);
						}}
					/>
				{/if}
			{/if}
		</div>
	</div>
</article>

<style>
	.post {
		position: relative;
		padding: 14px 16px 10px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.post[data-variant='feed'] {
		cursor: pointer;
	}

	@media (hover: hover) {
		.post[data-variant='feed']:hover {
			border-color: var(--border-strong);
		}
	}

	.post[data-variant='parent'],
	.post[data-variant='reply'] {
		cursor: pointer;
	}

	.context {
		display: flex;
		gap: 6px;
		align-items: center;
		margin: -2px 0 8px 54px;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.context :global(a) {
		font-weight: 600;
		color: var(--text-secondary);
		text-decoration: none;
	}

	.context :global(a:hover) {
		text-decoration: underline;
	}

	.body {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
	}

	.face {
		position: relative;
		align-self: start;
		border-radius: 50%;
	}

	/* Someone in the cluster: their community's ink round their picture. */
	.face[data-ringed] :global(.avatar) {
		box-shadow:
			0 0 0 2px var(--bg-elevated),
			0 0 0 4px var(--ring);
	}

	/* A parent shown for context: a line from its picture down to the reply. */
	.post[data-threaded] .face::after {
		position: absolute;
		top: calc(100% + 8px);
		left: 50%;
		width: 2px;
		height: 200px;
		content: '';
		background: var(--border-medium);
		translate: -50% 0;
	}

	.post[data-threaded] {
		overflow: hidden;
	}

	.main {
		min-width: 0;
	}

	/*
	 * Who wrote it, in two lines beside the picture: the name, with their
	 * label and community and how long ago, and under it their handle, whole
	 * wherever it fits. The two lines stand about as tall as the picture.
	 */
	.by {
		display: grid;
		grid-template-columns: minmax(0, max-content) auto minmax(0, 1fr) auto;
		grid-template-areas:
			'name where . time'
			'handle handle handle handle';
		column-gap: 8px;
		row-gap: 2px;
		align-items: baseline;
		min-width: 0;
		line-height: 1.3;
	}

	.name {
		grid-area: name;
		overflow: hidden;
		font-weight: 650;
		color: var(--text-primary);
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.name:hover {
		text-decoration: underline;
	}

	.handle {
		grid-area: handle;
		min-width: 0;
		overflow: hidden;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.where {
		display: inline-flex;
		grid-area: where;
		gap: 4px;
		align-items: center;
		align-self: center;
		font-size: calc(0.74rem * var(--mono-scale));
	}

	.tier {
		width: 8px;
		height: 8px;
		border: 1.5px solid var(--ring, var(--room));
		border-radius: 1px;
	}

	.tier[data-tier='simcluster'] {
		background: var(--ring, var(--room));
	}

	.letter {
		font-weight: 700;
		color: color-mix(in srgb, var(--ring, var(--room)) var(--name-mix), var(--text-primary));
	}

	.time {
		grid-area: time;
		justify-self: end;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-decoration: none;
		white-space: nowrap;
	}

	.time:hover {
		color: var(--text-primary);
		text-decoration: underline;
	}

	.text {
		margin-top: 6px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.post[data-variant='focus'] .text {
		margin-top: 12px;
		font-size: 1.16rem;
		line-height: 1.45;
	}

	.post[data-variant='focus'] .by {
		align-self: center;
	}

	/*
	 * The post a thread is about: picture and name side by side, and under
	 * them everything else the full width of the card. The picture's column
	 * has a set width, or the words under it, which span both columns, would
	 * widen it.
	 */
	.post[data-variant='focus'] .body {
		grid-template-columns: 48px minmax(0, 1fr);
		align-items: center;
	}

	.post[data-variant='focus'] .main {
		display: contents;
	}

	/* Global, so it reaches the buttons and the reply box, which are other components. */
	.post[data-variant='focus'] .main > :global(:not(.by)) {
		grid-column: 1 / -1;
	}

	.post[data-variant='focus'] .name,
	.post[data-variant='focus'] .handle {
		max-width: 100%;
	}

	.post[data-variant='focus'] .name {
		font-size: 1.08rem;
	}

	.post[data-variant='parent'] {
		padding-bottom: 12px;
		border-bottom-style: dashed;
	}

	/* Its smaller picture sits in a column as wide as the reply's, so the line runs down into it. */
	.post[data-variant='parent'] .face {
		display: flex;
		justify-content: center;
		width: 42px;
	}

	.post[data-variant='parent'] .text {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.94rem;
		color: var(--text-secondary);
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
	}

	.carries {
		margin-top: 4px;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.when {
		margin-top: 12px;
		padding-top: 10px;
		font-size: calc(0.84rem * var(--mono-scale));
		color: var(--text-tertiary);
		border-top: 1px solid var(--border-subtle);
	}

	.covered {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
		margin-top: 8px;
		padding: 12px 14px;
		background: var(--surface-subtle);
		border: 1px dashed var(--border-medium);
		border-radius: var(--radius-card);
	}

	.covered .mono {
		font-weight: 600;
		color: var(--text-secondary);
	}

	@media (max-width: 760px) {
		.post {
			padding: 12px 12px 8px;
		}

		.body {
			gap: 10px;
		}

		.context {
			margin-left: 52px;
		}
	}
</style>
