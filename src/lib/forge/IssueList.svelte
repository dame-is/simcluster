<script lang="ts">
	import { wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { forge } from './forge.svelte.ts';
	import IssueRow from './IssueRow.svelte';
	import { forgeHref, tangledAt } from './link.ts';

	/**
	 * The repository's issues on Tangled, open or closed, newest first. The
	 * names of who opened them are read from their public profiles: an issue
	 * on Tangled is public, so that tells nobody anything new.
	 */
	let { state }: { state: 'open' | 'closed' } = $props();

	const list = $derived(
		forge.issues(state).then((r) => {
			wantProfiles(r.issues.flatMap((i) => (i.author ? [i.author] : [])));
			return r;
		})
	);
</script>

<section class="issues" aria-labelledby="issues-title">
	<div class="head">
		<h3 id="issues-title">Issues</h3>
		<div class="states" role="group" aria-label="Which issues">
			<a
				class="btn"
				data-size="small"
				aria-current={state === 'open' ? 'page' : undefined}
				href={forgeHref({ view: 'issues', state: 'open' })}
			>
				Open{#if forge.openCount !== null}&nbsp;<span class="mono">{forge.openCount}</span>{/if}
			</a>
			<a
				class="btn"
				data-size="small"
				aria-current={state === 'closed' ? 'page' : undefined}
				href={forgeHref({ view: 'issues', state: 'closed' })}
			>
				Closed{#if forge.closedCount !== null}&nbsp;<span class="mono">
						{forge.closedCount}
					</span>{/if}
			</a>
		</div>
	</div>

	<Skeleton of={list} label="Reading the issues…">
		{#snippet bones()}
			<ul class="list card" aria-hidden="true">
				{#each [66, 48, 72] as w, i (i)}
					<li>
						<i class="bone" style:--bone-w="{w}%"></i><i class="bone small" style:--bone-w="10em"
						></i>
					</li>
				{/each}
			</ul>
		{/snippet}
		{#snippet failed()}
			<p class="card problem" role="alert">
				Tangled didn’t send the issues just now.
				<button class="btn" data-size="small" type="button" onclick={() => forge.retry()}>
					Try again
				</button>
				<a href={tangledAt(forge.ref).issues} target="_blank" rel="noopener noreferrer">
					See them on tangled.org
				</a>
			</p>
		{/snippet}
		{#snippet children(read)}
			{#if read.issues.length}
				<ul class="list card">
					{#each read.issues as issue (issue.key)}
						<li><IssueRow {issue} /></li>
					{/each}
				</ul>
				{#if read.cursor}
					<p class="small muted">
						The newest {read.issues.length}.
						<a href={tangledAt(forge.ref).issues} target="_blank" rel="noopener noreferrer">
							The rest are on tangled.org
						</a>.
					</p>
				{/if}
			{:else}
				<p class="card empty">
					{state === 'open' ? 'No open issues.' : 'No closed issues yet.'}
					<a href={forgeHref({ view: 'new', kind: 'problem', about: null, from: null })}>
						Report a problem
					</a>
					or
					<a href={forgeHref({ view: 'new', kind: 'idea', about: null, from: null })}>
						suggest something
					</a>.
				</p>
			{/if}
		{/snippet}
	</Skeleton>
</section>

<style>
	.issues {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
		justify-content: space-between;
	}

	.states {
		display: flex;
		gap: 6px;
	}

	.states .btn {
		text-decoration: none;
	}

	.list {
		display: grid;
		padding: 0;
	}

	.list li {
		display: grid;
		gap: 6px;
		padding: 12px 14px;
		border-top: 1px solid var(--border-subtle);
	}

	.list li:first-child {
		border-top: none;
	}

	.empty,
	.problem {
		padding: 16px;
	}

	.problem {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		border-color: var(--danger-border);
	}

	/* The one open, drawn as a pressed button is. */
	.states .btn[aria-current='page'] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}
</style>
