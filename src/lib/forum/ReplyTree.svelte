<script lang="ts">
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { count } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, PANEL, still } from '#lib/ui/motion.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import PinIcon from '#lib/talk/PinIcon.svelte';
	import { pinLine, type Pin } from '#lib/talk/pins.ts';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import RichText from '#lib/talk/RichText.svelte';
	import ReplyTree from './ReplyTree.svelte';
	import { anchorOf, type TreeNode } from './tree.ts';
	import type { RepliesUi } from './ui.svelte.ts';

	/**
	 * Replies at one level of a thread, or of the replies under an icebreaker
	 * answer, each with the replies to it under it, set in a step, down to
	 * INDENTS steps; deeper than that they stay
	 * in line and say who they answer. The line down the side of a reply's
	 * replies folds them away with it, as the arrow on its card does. A
	 * folded reply is one line: who wrote it, its first words, and how many
	 * replies went with it. Pressing anywhere on that line opens it again.
	 *
	 * A reply that arrives while the thread is open opens its own space and
	 * is tinted for a moment, as replies always have been here. One sent from
	 * under another reply is brought into view, since it goes at the end of
	 * that reply's replies and may be out of sight.
	 *
	 * In the forum, a reply to the thread itself can be pinned to the top of
	 * the replies, with what is under it, by whoever may pin
	 * (src/lib/talk/pins.ts). The forum puts the pinned ones first; here they
	 * say so.
	 *
	 * `compact` is for replies inside a card, as under an answer: no card of
	 * their own, and smaller discs, with the folding, the steps and the lines
	 * the same.
	 *
	 * A reply from someone hidden from the member (src/lib/blocks) is a stub
	 * with the replies to it still under it, and can't be answered. In a
	 * thread that is `closed` (its start is a stub), the member can't reply at all.
	 */
	let {
		nodes,
		post,
		link,
		ui,
		depth = 0,
		above = null,
		first = [],
		target = null,
		pins = new Map(),
		pinnable = false,
		closed = false,
		compact = false,
		maxlength = 4000
	}: {
		nodes: readonly TreeNode[];
		/** Send a reply to the reply with id `parent`: its new id, or null when it could not go. */
		post: (body: string, parent: string) => string | null;
		/** The address of a reply, for Copy link. */
		link: (id: string) => string;
		/** What has been folded, answered and written here this visit. */
		ui: RepliesUi;
		/** How many replies up the thread these are: 0 for replies to the thread itself. */
		depth?: number;
		/** Who wrote the reply these answer, if they answer one. */
		above?: Author | null;
		/** The DIDs of the people in the thread, to list first when mentioning. */
		first?: readonly string[];
		/** The reply the address points to, marked so it can be found. */
		target?: string | null;
		/** The replies to the thread that are pinned, by id: only at the top, where `depth` is 0. */
		pins?: ReadonlyMap<string, Pin>;
		/** Whether the replies at the top (depth 0) can be pinned there: in the forum. */
		pinnable?: boolean;
		/** Whether the member can't reply in the thread: its start is a stub. */
		closed?: boolean;
		/** Replies inside a card, without cards of their own. */
		compact?: boolean;
		/** How long a reply can be, in characters. */
		maxlength?: number;
	} = $props();

	/** How many steps in replies are set before they stay in line. */
	const INDENTS = 5;

	function send(event: SubmitEvent, parent: string) {
		event.preventDefault();
		const words = ui.drafts.get(parent) ?? '';
		const id = post(words, parent);
		if (!id) return;
		store.ifRefused(id, () => ui.giveBack(parent, words));
		ui.drafts.delete(parent);
		ui.answering = null;
		ui.collapsed.delete(parent);
		ui.reveal = id;
	}

	/** Bring a reply just sent into view, once it has opened its space. */
	const reveal = (id: string) => (node: HTMLElement) => {
		if (ui.reveal !== id) return;
		ui.reveal = null;
		const timer = setTimeout(
			() => node.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }),
			still() ? 0 : PANEL + 20
		);
		return () => clearTimeout(timer);
	};
</script>

<ol class="tree">
	{#each nodes as node (node.id)}
		{const folded = $derived(ui.collapsed.has(node.id))}
		{const anchor = $derived(anchorOf(node.id))}
		{const reply = $derived(node.reply)}
		{const veil = $derived(reply ? hidden.veilOf(reply) : null)}
		{const who = $derived(
			!reply
				? 'the reply that is no longer here'
				: veil
					? 'a hidden reply'
					: `the reply from ${reply.by.name}`
		)}
		{const draft = $derived(ui.drafts.get(node.id) ?? '')}
		{const pin = $derived(depth === 0 && reply ? (pins.get(node.id) ?? null) : null)}
		<li
			class="node"
			id={anchor}
			data-target={target === node.id || undefined}
			{@attach reveal(node.id)}
		>
			<!-- A link to the reply lands on its card, not on the replies under it. -->
			<article
				class={['post', !compact && 'card']}
				data-land
				data-compact={compact || undefined}
				data-folded={folded || undefined}
				data-gone={!reply || veil || undefined}
				data-pinned={pin ? true : undefined}
				in:fresh
			>
				{#if pin && !folded}
					<p class="pinned small"><PinIcon size={13} />{pinLine(pin, clock.now)}</p>
				{/if}
				<div class="by">
					{#if reply && veil && folded}
						<!-- Folded, the whole card opens it, so the stub's Show waits until it is open. -->
						<span class="small muted">{sayVeiled(veil, 'reply')}</span>
					{:else if reply && veil}
						<Veiled {veil} what="reply" ids={[reply.id]} />
					{:else if reply}
						<Disc author={reply.by} size={folded || compact ? 22 : 26} peek />
						<Byline by={reply.by} at={reply.at} />
						{#if depth > INDENTS && above}
							<span class="to small muted">to {above.name}</span>
						{/if}
					{:else}
						<span class="small muted">A reply that is no longer here</span>
					{/if}
					{#if folded}
						{#if pin}<PinIcon class="folded-pin" size={13} /><span class="sr-only">
								Pinned.
							</span>{/if}
						{#if reply && !veil}<span class="gist small muted">
								{snippet(reply.body, 120)}
							</span>{/if}
						{#if node.under}<span class="pill">+{node.under}</span>{/if}
					{/if}
					<button
						class="fold"
						type="button"
						aria-expanded={!folded}
						title={folded ? 'Open' : 'Fold away'}
						onclick={() => ui.toggle(node.id)}
					>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
						</svg>
						<span class="sr-only">
							{folded ? 'Open' : 'Fold away'}
							{who}{node.under ? `, with ${count(node.under, 'reply', 'replies')} under it` : ''}
						</span>
					</button>
				</div>

				{#if reply && !veil && !folded}
					<RichText text={reply.body} />
					<Reactions on="reply" id={node.id} what={who} add={false} />
					{#if store.me}
						<div class="acts">
							{#if !closed}<button
									class="act"
									type="button"
									aria-expanded={ui.answering === node.id}
									onclick={() => ui.answer(node.id)}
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
								</button>{/if}
							{#if !store.sending(node.id)}
								<ReactButton on="reply" id={node.id} what={who} label />
							{/if}
							<ModMenu
								class="acts-more"
								collection={COLLECTIONS.reply}
								id={node.id}
								by={reply.by}
								what="this reply"
								link={link(node.id)}
								pinnable={pinnable && depth === 0}
							/>
						</div>
						{#if ui.answering === node.id && !closed}
							<form class="answer" onsubmit={(event) => send(event, node.id)}>
								<label class="label" for="{anchor}-field">
									Reply to {reply.by.name} as {store.me.name}
								</label>
								<MentionField
									id="{anchor}-field"
									rows={compact ? 2 : 3}
									{maxlength}
									focus
									required
									{first}
									bind:value={() => draft, (v) => ui.drafts.set(node.id, v)}
									oncancel={() => ui.answer(null)}
								/>
								<div class="answer-acts">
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
										onclick={() => ui.answer(null)}
									>
										Cancel
									</button>
								</div>
							</form>
						{/if}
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
						<!-- A wider place to press than the arrow, for a pointer; the arrow is the way for everything else. -->
						<button
							class="rail"
							type="button"
							tabindex="-1"
							aria-hidden="true"
							title="Fold away"
							onclick={() => ui.toggle(node.id)}
						></button>
					{/if}
					<!-- Always drawn, even with nothing in it, so the first reply to come in is tinted like the rest. -->
					<ReplyTree
						nodes={node.children}
						{post}
						{link}
						{ui}
						depth={depth + 1}
						above={reply && !veil ? reply.by : null}
						{first}
						{target}
						{pinnable}
						{closed}
						{compact}
						{maxlength}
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

	.node {
		scroll-margin-block: calc(var(--room-top) + 24px) 24px;
	}

	.post {
		position: relative;
		display: grid;
		gap: 10px;
		padding: 18px 20px;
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

	.fold {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 30px;
		height: 30px;
		margin: -6px -8px -6px auto;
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

	/* Folded: one line, and the whole of it opens it again. */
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

	/* A reply pinned to the top, edged in the room's colour, with what pins it over who wrote it. */
	.post[data-pinned] {
		border-color: color-mix(in srgb, var(--room) 55%, var(--border-medium));
	}

	.pinned {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: -2px 0 -4px;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.pinned :global(svg),
	.by :global(.folded-pin) {
		flex: none;
		color: var(--room);
	}

	.post[data-gone] {
		background: transparent;
		border-style: dashed;
	}

	.post[data-gone]:not([data-folded]) {
		padding-block: 12px;
	}

	/* The reply the address points to. */
	.node[data-target] > .post {
		border-color: var(--room);
		box-shadow: 0 0 0 1px var(--room);
	}

	.acts {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: -4px 0 -6px -8px;
	}

	/* Report, and Hide for a moderator, at the far end of the row. */
	.acts :global(.acts-more) {
		margin-left: auto;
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
		gap: 10px;
		margin-top: 4px;
	}

	.answer .label {
		margin-bottom: 0;
	}

	.answer-acts {
		display: flex;
		gap: 8px;
	}

	/* The replies to a reply: a step in, with a line down the side to fold them by. */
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

	/* Inside a card, as under an answer: no card of their own. */
	.post[data-compact],
	.post[data-compact][data-folded],
	.post[data-compact][data-gone]:not([data-folded]) {
		gap: 6px;
		padding: 0;
	}

	.post[data-compact][data-folded] {
		gap: 0;
	}

	@media (hover: hover) {
		.post[data-compact][data-folded]:hover .gist {
			color: var(--text-secondary);
		}
	}

	.node[data-target] > .post[data-compact] {
		margin: -6px -8px;
		padding: 6px 8px;
		background: color-mix(in srgb, var(--room) 10%, transparent);
		border-radius: var(--radius-control);
		box-shadow: 0 0 0 1px var(--room);
	}

	@media (max-width: 760px) {
		.post:not([data-compact]) {
			padding: 16px;
		}

		.post[data-folded]:not([data-compact]) {
			padding-block: 8px;
		}

		.kids {
			--indent: 14px;
		}

		.fold {
			width: 40px;
			height: 40px;
			margin-block: -10px;
		}
	}
</style>
