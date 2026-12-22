<script lang="ts">
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import RichText from '#lib/talk/RichText.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { forge } from './forge.svelte.ts';
	import { forgeHref, tangledAt } from './link.ts';

	/**
	 * One issue on Tangled: its title, whether it is open, who opened it and
	 * when, what they wrote, and the comments on it, oldest first. Tangled
	 * writes its words in markdown; here they are shown as written, with
	 * their links made links. Answering is done on Tangled, which the page
	 * links to.
	 */
	let { key }: { key: string } = $props();

	const issue = $derived(forge.issue(key));
	const thread = $derived.by(() => {
		// `forge.comments` reads this too, but after the issue is in, when it is no longer tracked.
		void forge.tries;
		return issue.then(async (found) => {
			if (!found) return { found, comments: [] };
			const comments = await forge.comments(found.uri).catch(() => null);
			wantProfiles(
				[found.author, ...(comments ?? []).map((c) => c.author)].filter((d): d is string => !!d)
			);
			return { found, comments };
		});
	});
	const page = $derived(tangledAt(forge.ref).issue(key));
</script>

<Skeleton of={thread} label="Reading the issue…">
	{#snippet bones()}
		<article class="card issue" aria-hidden="true">
			<i class="bone" style:--bone-w="60%" style:--bone-h="1.4em"></i>
			<i class="bone small" style:--bone-w="12em"></i>
			{#each [90, 84, 70] as w, i (i)}<i class="bone" style:--bone-w="{w}%"></i>{/each}
		</article>
	{/snippet}
	{#snippet failed()}
		<p class="card problem" role="alert">
			Tangled didn’t send this issue just now.
			<button class="btn" data-size="small" type="button" onclick={() => forge.retry()}>
				Try again
			</button>
			<a href={page} target="_blank" rel="noopener noreferrer">Open it on tangled.org</a>
		</p>
	{/snippet}
	{#snippet children({ found, comments })}
		{#if !found}
			<p class="card problem" role="alert">
				There is no issue at this address on the site’s repository. It may have been taken down.
				<a href={forgeHref({ view: 'issues', state: 'open' })}>See the issues</a>
			</p>
		{:else}
			<article class="card issue" aria-labelledby="issue-title">
				<header>
					<span class="pill mono" data-state={found.state}>
						{found.state === 'open' ? 'Open' : 'Closed'}
					</span>
					<h3 id="issue-title">{found.title}</h3>
					{#if found.author}
						<Byline
							by={{ id: found.author, name: nameOf(found.author) }}
							at={Date.parse(found.createdAt)}
						/>
					{/if}
				</header>
				{#if found.body.trim()}
					<RichText text={found.body} />
				{:else}
					<p class="muted small">Nothing written under the title.</p>
				{/if}
			</article>

			<section class="comments" aria-labelledby="comments-title">
				<h4 id="comments-title">
					{comments === null
						? 'Comments'
						: comments.length
							? `${comments.length} ${comments.length === 1 ? 'comment' : 'comments'}`
							: 'No comments yet'}
				</h4>
				{#if comments === null}
					<p class="small muted">
						Tangled didn’t send the comments just now.
						<button class="btn" data-size="small" type="button" onclick={() => forge.retry()}>
							Try again
						</button>
					</p>
				{:else if comments.length}
					<ol class="list">
						{#each comments as comment (comment.uri)}
							<li class="card comment">
								{#if comment.author}
									<Byline
										by={{ id: comment.author, name: nameOf(comment.author) }}
										at={Date.parse(comment.createdAt)}
									/>
								{/if}
								<RichText text={comment.body} />
							</li>
						{/each}
					</ol>
				{/if}
				<p class="small">
					<a class="btn" data-size="small" href={page} target="_blank" rel="noopener noreferrer">
						Answer on tangled.org
					</a>
				</p>
			</section>
		{/if}
	{/snippet}
</Skeleton>

<style>
	.issue {
		display: grid;
		gap: 14px;
		padding: 18px 20px;
	}

	header {
		display: grid;
		gap: 6px;
		justify-items: start;
	}

	h3 {
		font-size: 1.4rem;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	.pill {
		padding: 1px 8px;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		border: 1px solid var(--room);
		border-radius: var(--radius-pill);
	}

	.pill[data-state='open'] {
		color: var(--on-room);
		background: var(--room);
	}

	.comments {
		display: grid;
		gap: 12px;
		margin-top: var(--cell);
	}

	.list {
		display: grid;
		gap: 10px;
	}

	.comment {
		display: grid;
		gap: 8px;
		padding: 14px 16px;
	}

	.problem {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		padding: 16px;
		border-color: var(--danger-border);
	}
</style>
