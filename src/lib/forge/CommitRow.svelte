<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { messageOf, shortHash } from './code.ts';
	import { forge } from './forge.svelte.ts';
	import { tangledAt } from './link.ts';
	import type { Commit } from './tangled.ts';

	/**
	 * One change: its first line, who made it as git has it (a name, not an
	 * account), when, and its short name, which opens it on Tangled with
	 * every line it changed. The rest of its message folds out when there is
	 * more (`full`), with git's trailers left off.
	 */
	let {
		commit,
		full = false,
		compact = false
	}: {
		commit: Commit;
		full?: boolean;
		/** Beside the room, where a long first line is cut at two lines. */
		compact?: boolean;
	} = $props();

	const message = $derived(messageOf(commit.message));
	const when = $derived(Date.parse(commit.committer?.when ?? commit.author?.when ?? ''));
</script>

<article class="commit" data-compact={compact || undefined}>
	<div class="line">
		{#if full && message.body}
			<details>
				<summary class="title">{message.title}</summary>
				<p class="body">{message.body}</p>
			</details>
		{:else}
			<p class="title" title={compact ? message.title : undefined}>{message.title}</p>
		{/if}
		<a
			class="hash mono"
			href={tangledAt(forge.ref).commit(commit.hash)}
			target="_blank"
			rel="noopener noreferrer"
			title="This change on tangled.org, with every line it changed"
		>
			{shortHash(commit.hash)}
		</a>
	</div>
	<p class="meta small muted">
		{commit.author?.name || 'Someone'}
		{#if Number.isFinite(when)}
			· <time datetime={new Date(when).toISOString()} title={new Date(when).toLocaleString()}>
				{timeAgo(when, clock.now)}
			</time>
		{/if}
	</p>
</article>

<style>
	.commit {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.line {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 12px;
		align-items: baseline;
	}

	.title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	[data-compact] .title {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.94rem;
		line-height: 1.35;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	summary.title {
		cursor: pointer;
	}

	.body {
		margin-top: 8px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--text-secondary);
		font-size: 0.94rem;
	}

	.hash {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.meta {
		margin: 0;
	}
</style>
