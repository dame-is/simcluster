<script lang="ts">
	import { REDTHAT } from '#lib/atproto/config.ts';
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { count } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import { anchorOf, type TreeNode } from '#lib/forum/tree.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { snippet } from '#lib/notifications/notes.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import { people } from '#lib/talk/people.svelte.ts';
	import RichText from '#lib/talk/RichText.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, PANEL, still } from '#lib/ui/motion.ts';
	import CommentTree from './CommentTree.svelte';
	import { commentRecord, fits, LIMITS, refTo, type Comment, type Post } from './community.ts';
	import Pictures from './Pictures.svelte';
	import type { RedthatSpace } from './space.svelte.ts';
	import { redthatUi } from './ui.svelte.ts';
	import Votes from './Votes.svelte';

	/**
	 * The comments at one level of a post, each with the answers to it under
	 * it, the best-liked first; set in a step, down to INDENTS steps, and in
	 * line deeper than that, saying who they answer. It works as the forum's
	 * replies do (src/lib/forum/ReplyTree.svelte): the line down the side
	 * folds a comment's answers away, a folded comment is one line, and a
	 * comment from someone hidden from the member is a stub that can't be
	 * answered. Here each can be voted on, has its pictures, and is signed
	 * with its writer's name and handle. Its corner has the "…" with what else
	 * can be done, Delete for whoever wrote it among them, beside the button
	 * that folds it away.
	 */
	let {
		nodes,
		post,
		space,
		depth = 0,
		above = null,
		first = [],
		target = null,
		closed = false
	}: {
		nodes: readonly TreeNode<Comment>[];
		post: Post;
		space: RedthatSpace;
		/** How far down these are: 0 for comments on the post itself. */
		depth?: number;
		/** Who wrote the comment these answer, if they answer one. */
		above?: Author | null;
		/** The DIDs of the people in the post, to list first when mentioning. */
		first?: readonly string[];
		/** The comment the address points to, marked so it can be found. */
		target?: string | null;
		/** Whether the member can't comment: the post is a stub. */
		closed?: boolean;
	} = $props();

	const INDENTS = 5;

	let sending = $state<string | null>(null);
	let problem = $state<{ on: string; said: string } | null>(null);

	async function send(event: SubmitEvent, parent: Comment) {
		event.preventDefault();
		const text = redthatUi.drafts.get(parent.id) ?? '';
		if (!text.trim() || !fits(text, LIMITS.comment) || sending) return;
		sending = parent.id;
		problem = null;
		try {
			const written = await space.write(
				commentRecord({
					root: refTo(post),
					parent: refTo(parent),
					text,
					members: people.byHandle
				})
			);
			if (!written) {
				problem = { on: parent.id, said: space.error ?? 'That didn’t save. Try again.' };
				space.dismiss();
				return;
			}
			void space.voteUp(written);
			redthatUi.drafts.delete(parent.id);
			redthatUi.answering = null;
			redthatUi.collapsed.delete(parent.id);
			redthatUi.reveal = written.id;
		} finally {
			sending = null;
		}
	}

	const vote = (comment: Comment) => (direction: 'up' | 'down' | null) =>
		space.vote(comment, direction);

	const unsay = (comment: Comment) => () => space.remove(REDTHAT.collections.comment, comment.rkey);

	/** Bring a comment just sent into view, once it has opened its space. */
	const reveal = (id: string) => (node: HTMLElement) => {
		if (redthatUi.reveal !== id) return;
		redthatUi.reveal = null;
		const timer = setTimeout(
			() => node.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }),
			still() ? 0 : PANEL + 20
		);
		return () => clearTimeout(timer);
	};
</script>

<ol class="tree">
	{#each nodes as node (node.id)}
		{const folded = $derived(redthatUi.collapsed.has(node.id))}
		{const anchor = $derived(anchorOf(node.id))}
		{const comment = $derived(node.reply)}
		{const veil = $derived(comment ? hidden.veilOf(comment) : null)}
		{const who = $derived(
			!comment
				? 'the comment that is no longer here'
				: veil
					? 'a hidden comment'
					: `the comment from ${handleName(comment.by.id)}`
		)}
		{const draft = $derived(redthatUi.drafts.get(node.id) ?? '')}
		<li
			class="node"
			id={anchor}
			data-target={target === node.id || undefined}
			{@attach reveal(node.id)}
		>
			<article
				class="card post"
				data-land
				data-folded={folded || undefined}
				data-gone={!comment || veil || undefined}
				in:fresh
			>
				<div class="by">
					{#if comment && veil && folded}
						<span class="small muted">{sayVeiled(veil, 'comment')}</span>
					{:else if comment && veil}
						<Veiled {veil} what="comment" ids={[comment.id]} />
					{:else if comment}
						<Disc author={comment.by} size={folded ? 22 : 26} peek />
						<Byline by={comment.by} at={comment.at} both={!folded} />
						{#if depth > INDENTS && above}
							<span class="to small muted">to {handleName(above.id)}</span>
						{/if}
					{:else}
						<span class="small muted">A comment that is no longer here</span>
					{/if}
					{#if folded}
						{#if comment && !veil}<span class="gist small muted">
								{snippet(comment.text, 120)}
							</span>{/if}
						{#if node.under}<span class="pill">+{node.under}</span>{/if}
					{/if}
					<span class="corner">
						{#if comment && !veil && !folded}
							<ModMenu
								collection={REDTHAT.collections.comment}
								id={node.id}
								uri={comment.uri}
								by={comment.by}
								what="this comment"
								remove={comment.mine ? unsay(comment) : undefined}
							/>
						{/if}
						<button
							class="fold"
							type="button"
							aria-expanded={!folded}
							title={folded ? 'Open' : 'Fold away'}
							onclick={() => redthatUi.toggle(node.id)}
						>
							<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
							</svg>
							<span class="sr-only">
								{folded ? 'Open' : 'Fold away'}
								{who}{node.under ? `, with ${count(node.under, 'answer')} under it` : ''}
							</span>
						</button>
					</span>
				</div>

				{#if comment && !veil && !folded}
					{#if comment.text}<RichText text={comment.text} facets={comment.facets} />{/if}
					{#if comment.pictures.length}<Pictures
							{space}
							pictures={comment.pictures}
							warnings={comment.warnings}
						/>{/if}
					<div class="acts">
						<Votes tally={comment.tally} what={who} vote={vote(comment)} row />
						{#if !closed}
							<button
								class="act"
								type="button"
								aria-expanded={redthatUi.answering === node.id}
								onclick={() => redthatUi.answer(node.id)}
							>
								<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
									<path
										d="M6.5 4 3 7.5 6.5 11M3.5 7.5h6a3.5 3.5 0 0 1 3.5 3.5v1"
										fill="none"
										stroke="currentColor"
										stroke-width="1.5"
									/>
								</svg>
								Reply<span class="sr-only"> to {handleName(comment.by.id)}</span>
							</button>
						{/if}
					</div>
					{#if redthatUi.answering === node.id && !closed}
						<form class="answer" onsubmit={(event) => send(event, comment)}>
							<label class="label" for="{anchor}-field">Reply to {handleName(comment.by.id)}</label>
							<MentionField
								id="{anchor}-field"
								rows={3}
								focus
								required
								maxlength={LIMITS.comment}
								{first}
								bind:value={() => draft, (v) => redthatUi.drafts.set(node.id, v)}
								oncancel={() => redthatUi.answer(null)}
							/>
							{#if problem?.on === node.id}
								<p class="small bad" role="alert">{problem.said}</p>
							{/if}
							<div class="answer-acts">
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									onclick={() => redthatUi.answer(null)}
								>
									Cancel
								</button>
								<button
									class="btn"
									data-kind="primary"
									data-size="small"
									type="submit"
									disabled={!draft.trim() || !fits(draft, LIMITS.comment) || !!sending}
								>
									{sending === node.id ? 'Posting…' : 'Post reply'}
								</button>
							</div>
						</form>
					{/if}
				{/if}
			</article>

			{#if !folded}
				<div
					class="kids"
					data-flat={depth + 1 > INDENTS || undefined}
					data-empty={!node.children.length || undefined}
				>
					{#if node.children.length}
						<button
							class="rail"
							type="button"
							tabindex="-1"
							aria-hidden="true"
							title="Fold away"
							onclick={() => redthatUi.toggle(node.id)}
						></button>
					{/if}
					<CommentTree
						nodes={node.children}
						{post}
						{space}
						depth={depth + 1}
						above={comment && !veil ? comment.by : null}
						{first}
						{target}
						{closed}
					/>
				</div>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.tree,
	.node {
		display: grid;
		gap: 12px;
	}

	/* With no comments yet there is nothing to leave a gap on both sides of. */
	.tree:not(:has(> .node)) {
		display: none;
	}

	.node {
		scroll-margin-block: calc(var(--room-top) + 24px) 24px;
	}

	.post {
		position: relative;
		display: grid;
		gap: 10px;
		padding: 16px 18px;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.to {
		white-space: nowrap;
	}

	/* Level with the first line of the byline, however many lines a long handle makes of it. */
	.corner {
		display: flex;
		flex: none;
		align-items: center;
		align-self: start;
		margin: -2px -8px -2px auto;
	}

	.fold {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 30px;
		height: 30px;
		padding: 0;
		color: var(--text-tertiary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.fold svg {
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.fold:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.post[data-folded] {
		gap: 0;
		padding-block: 10px;
		cursor: pointer;
	}

	.post[data-folded] .fold svg {
		rotate: -90deg;
	}

	.post[data-folded] .fold::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}

	@media (hover: hover) {
		.post[data-folded]:hover {
			border-color: var(--border-strong);
		}
	}

	.gist {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.post[data-gone] {
		background: transparent;
		border-style: dashed;
	}

	.post[data-gone]:not([data-folded]) {
		padding-block: 12px;
	}

	.node[data-target] > .post {
		border-color: var(--room);
		box-shadow: 0 0 0 1px var(--room);
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin: 0 0 -4px;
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

	.answer {
		display: grid;
		gap: 6px;
		margin-top: 4px;
	}

	.answer .label {
		margin-bottom: 0;
	}

	.answer-acts {
		display: flex;
		justify-content: end;
		gap: 8px;
		margin-top: 4px;
	}

	.bad {
		margin: 0;
		color: var(--danger);
	}

	.kids {
		--indent: 22px;
		position: relative;
		padding-left: var(--indent);
	}

	.kids[data-empty] {
		display: none;
	}

	.kids[data-flat] {
		padding-left: 0;
	}

	.kids[data-flat] > .rail {
		display: none;
	}

	.rail {
		position: absolute;
		inset: -12px auto 0 0;
		width: var(--indent);
		padding: 0;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.rail::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 calc(var(--indent) / 2 - 1px);
		width: 2px;
		background: var(--border-medium);
		border-radius: 1px;
		transition: background var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.rail:hover::before {
			background: var(--room, var(--text-accent));
		}
	}

	@media (max-width: 760px) {
		.post {
			padding: 14px;
		}

		.post[data-folded] {
			padding-block: 8px;
		}

		.kids {
			--indent: 14px;
		}

		.fold {
			width: 38px;
			height: 40px;
		}

		.corner {
			margin-block: -7px;
			margin-right: -12px;
		}
	}
</style>
