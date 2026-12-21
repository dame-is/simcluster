<script lang="ts">
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { forgeHref } from './link.ts';
	import type { Issue } from './tangled.ts';

	/** One issue in a list: its title, who opened it and when, and how many have answered. */
	let { issue }: { issue: Issue } = $props();

	const when = $derived(Date.parse(issue.createdAt));
</script>

<a class="issue" href={forgeHref({ view: 'issue', key: issue.key })}>
	<span class="state" data-state={issue.state} aria-hidden="true"></span>
	<span class="text">
		<span class="title">{issue.title}</span>
		<span class="meta small muted">
			{#if issue.author}{nameOf(issue.author)}{/if}
			{#if Number.isFinite(when)}
				· {timeAgo(when, clock.now)}{/if}
			{#if issue.comments}
				· {count(issue.comments, 'comment')}{/if}
			<span class="sr-only">({issue.state})</span>
		</span>
	</span>
</a>

<style>
	.issue {
		display: grid;
		grid-template-columns: 10px minmax(0, 1fr);
		gap: 10px;
		align-items: start;
		color: inherit;
		text-decoration: none;
	}

	.state {
		width: 10px;
		height: 10px;
		margin-top: 0.4em;
		border: 2px solid var(--room);
		border-radius: 50%;
	}

	.state[data-state='open'] {
		background: var(--room);
	}

	.text {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.issue:hover .title {
		text-decoration: underline;
	}
</style>
