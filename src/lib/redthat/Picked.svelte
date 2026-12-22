<script lang="ts">
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import { count, hostOf } from '#lib/data/text.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import type { Comment, Direction, Post } from './community.ts';
	import { bestAnswer } from './layout.ts';
	import Votes from './Votes.svelte';

	/**
	 * The card beside the redth.at room's floor (./Floor.svelte) for the post
	 * that is picked on it: where it stands in the order, its topic, its
	 * title, where its link goes, the start of what it says, who posted it,
	 * its votes, how many comments it has and the best-liked of them, and
	 * the way in. The floor's tiles have no room for votes, so this is where
	 * a post is voted on without opening it.
	 *
	 * It stays in view while the floor scrolls beside it. A post from someone
	 * hidden from the member says only that, and can still be opened, where
	 * the stub has a way to show it.
	 */
	let {
		post,
		place,
		comments,
		href,
		vote
	}: {
		post: Post;
		/** Where the post stands in the order picked, the first 1. */
		place: number;
		comments: readonly Comment[] | undefined;
		href: string;
		vote: (direction: Direction | null) => Promise<boolean>;
	} = $props();

	const why = $derived(hidden.veilOf(post));
	const site = $derived(
		post.embed?.kind === 'link' || post.embed?.kind === 'article' ? hostOf(post.embed.uri) : null
	);
	const shots = $derived(post.embed?.kind === 'images' ? post.embed.images.length : 0);
	const best = $derived(bestAnswer(comments));
</script>

<aside class="card picked" aria-label="The post picked on the floor">
	<p class="kicker">
		<span class="no mono">No. {place}</span>
		{#each why ? [] : post.topics.slice(0, 1) as name (name)}
			<span class="pill" data-topic>{name}</span>
		{/each}
	</p>

	{#if why}
		<p class="veiled">{sayVeiled(why, 'post')}</p>
	{:else}
		<div class="what">
			<h2 class="display"><a {href}>{post.title}</a></h2>
			{#if site}<span class="host mono">{site}</span>{/if}
			{#if post.text}<p class="gist">{snippet(post.text, 260)}</p>{/if}
		</div>
		<div class="by">
			<Disc author={post.by} size={26} peek /><Byline by={post.by} at={post.at} handle />
		</div>
		<div class="facts">
			<Votes tally={post.tally} what="“{post.title}”" {vote} row />
			<span class="fact mono">
				{count(post.comments, 'comment')}{#if shots}
					· {count(shots, 'picture')}{/if}
			</span>
		</div>
	{/if}

	<section class="answer" aria-labelledby="redthat-best">
		<h3 id="redthat-best">{best ? 'The best-liked answer so far' : 'No answers yet'}</h3>
		{#if best}
			<p>{snippet(best.text, 200)}</p>
			<p class="said mono">
				{handleName(best.by.id)} · {count(best.tally.score, 'point')}
			</p>
		{:else}
			<p class="muted">Open the post to be the first to say something.</p>
		{/if}
	</section>

	<a class="btn go" data-kind="primary" {href}>
		Open the post
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</a>
</aside>

<style>
	.picked {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 14px;
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		padding: 18px;
		overflow-y: auto;
		border-color: var(--room);
	}

	.kicker {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin: 0;
	}

	.no {
		font-size: calc(0.86rem * var(--mono-scale));
		font-weight: 700;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	/* The spaces in the mono are drawn in, as they are on the room's other topic pills. */
	.pill[data-topic] {
		word-spacing: -0.3em;
		color: var(--text-primary);
		border-color: var(--room);
	}

	.what {
		display: grid;
		gap: 6px;
		justify-items: start;
	}

	h2 {
		font-size: 1.4rem;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}

	h2 a {
		color: inherit;
		text-decoration: none;
	}

	@media (hover: hover) {
		h2 a:hover {
			text-decoration: underline;
			text-decoration-color: var(--room);
			text-underline-offset: 3px;
		}
	}

	.host {
		font-size: calc(0.84rem * var(--mono-scale));
		color: var(--text-tertiary);
		overflow-wrap: anywhere;
	}

	.gist {
		display: -webkit-box;
		margin: 0;
		color: var(--text-secondary);
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
	}

	.veiled {
		margin: 0;
		color: var(--text-secondary);
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 14px;
	}

	.fact {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-secondary);
	}

	/* What someone answered, set off from the post's own words. */
	.answer {
		display: grid;
		gap: 6px;
		padding: 12px 14px;
		background: var(--bg-secondary);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.answer p {
		margin: 0;
		font-size: 0.92rem;
		overflow-wrap: anywhere;
	}

	.answer .said {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.go {
		justify-self: start;
	}
</style>
