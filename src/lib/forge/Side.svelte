<script lang="ts" module>
	/** How many of the open issues and of the latest changes the side lists. */
	const SHOWN = 5;
</script>

<script lang="ts">
	import { count } from '#lib/data/text.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import CommitRow from './CommitRow.svelte';
	import { forge } from './forge.svelte.ts';
	import IssueRow from './IssueRow.svelte';
	import { forgeHref, githubAt, tangledAt } from './link.ts';
	import type { Where } from './where.ts';

	/**
	 * Beside the room: the way to report a problem or suggest something, the
	 * open issues, the latest changes, and the repository on Tangled and on
	 * GitHub with a few figures. On a phone this comes after the page, so
	 * under the list of every change the latest few are left out.
	 */
	let { where }: { where: Where } = $props();

	const about = $derived(where.view === 'blob' ? where.path : null);
	const name = $derived(about?.split('/').pop() ?? null);
	const latest = $derived(!(display.phone && where.view === 'commits'));

	/** The first three languages by size, then the rest together. */
	const languages = $derived.by(() => {
		const all = (forge.languages ?? []).filter((l) => l.percentage > 0);
		const top = all.slice(0, 3).map((l, i) => ({ ...l, ink: `var(--data-${i + 1})` }));
		const rest = all.slice(3).reduce((sum, l) => sum + l.percentage, 0);
		return rest > 0.5
			? [...top, { name: 'Other', size: 0, percentage: rest, ink: 'var(--data-muted)' }]
			: top;
	});

	/** Nothing is on its way: the repository wasn't found, and the room says so. */
	const lost = $derived(forge.status === 'failed');

	const percent = (n: number) => `${n < 1 ? '<1' : Math.round(n)}%`;
</script>

{#if where.view !== 'new'}
	<section class="card panel ask" aria-labelledby="ask-title">
		<h3 id="ask-title">Report or suggest</h3>
		<p class="small">
			{#if name}
				Something about <span class="mono">{name}</span>? Say what you saw, or what you’d change.
			{:else}
				Something broken, something missing, something you’d like. It goes in as an issue on
				Tangled.
			{/if}
		</p>
		<div class="buttons">
			<a class="btn" href={forgeHref({ view: 'new', kind: 'problem', about, from: null })}>
				Report a problem
			</a>
			<a class="btn" href={forgeHref({ view: 'new', kind: 'idea', about, from: null })}>
				Suggest something
			</a>
		</div>
	</section>
{/if}

<section class="card panel" aria-labelledby="open-title">
	<div class="head">
		<h3 id="open-title">Open issues</h3>
		{#if forge.openCount !== null}<span class="n mono">{forge.openCount}</span>{/if}
	</div>
	{#if forge.open === null && (forge.openDown || lost)}
		<p class="small muted">
			Tangled isn’t sending them just now.
			<button class="link" type="button" onclick={() => forge.retry()}>Try again</button>
		</p>
	{:else if forge.open === null}
		<ul class="rows" aria-hidden="true">
			{#each [70, 54] as w (w)}
				<li><i class="bone" style:--bone-w="{w}%"></i></li>
			{/each}
		</ul>
	{:else if forge.open.length}
		<ul class="rows">
			{#each forge.open.slice(0, SHOWN) as issue (issue.uri)}
				<li><IssueRow {issue} /></li>
			{/each}
		</ul>
	{:else}
		<p class="small muted">None open right now.</p>
	{/if}
	<a class="small" href={forgeHref({ view: 'issues', state: 'open' })}>All issues</a>
</section>

{#if latest}
	<section class="card panel" aria-labelledby="latest-title">
		<div class="head">
			<h3 id="latest-title">Latest changes</h3>
			{#if forge.total !== null}<span class="n mono" title={count(forge.total, 'change')}>
					{forge.total.toLocaleString()}
				</span>{/if}
		</div>
		{#if forge.recent === null && (forge.knotDown || lost)}
			<p class="small muted">
				{lost ? 'Tangled' : 'The knot that keeps the code'} isn’t answering just now.
				<button class="link" type="button" onclick={() => forge.retry()}>Try again</button>
			</p>
		{:else if forge.recent === null}
			<ul class="rows" aria-hidden="true">
				{#each [76, 60, 68] as w (w)}
					<li><i class="bone" style:--bone-w="{w}%"></i></li>
				{/each}
			</ul>
		{:else if forge.recent.length}
			<ul class="rows">
				{#each forge.recent.slice(0, SHOWN) as commit (commit.hash)}
					<li><CommitRow {commit} compact /></li>
				{/each}
			</ul>
		{/if}
		<a class="small" href={forgeHref({ view: 'commits' })}>Every change</a>
	</section>
{/if}

<section class="card panel" aria-labelledby="repo-title">
	<h3 id="repo-title">The repository</h3>
	{#if languages.length}
		<div class="langs">
			<div class="bar" aria-hidden="true">
				{#each languages as l (l.name)}
					<i style:flex-grow={l.percentage} style:background={l.ink}></i>
				{/each}
			</div>
			<ul class="legend small">
				{#each languages as l (l.name)}
					<li>
						<i style:background={l.ink} aria-hidden="true"></i>{l.name}
						<span class="muted">{percent(l.percentage)}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	<p class="small muted">
		On the <span class="mono">{forge.ref}</span> branch{#if forge.stars !== null}, with {count(
				forge.stars,
				'star'
			)} on Tangled{/if}.
	</p>
	<div class="buttons">
		<a
			class="btn"
			data-size="small"
			href={tangledAt(forge.ref).repo}
			target="_blank"
			rel="noopener noreferrer"
		>
			On tangled.org
		</a>
		<a
			class="btn"
			data-size="small"
			href={githubAt(forge.ref).repo}
			target="_blank"
			rel="noopener noreferrer"
		>
			On GitHub
		</a>
	</div>
</section>

<style>
	.panel {
		display: grid;
		gap: 12px;
		align-content: start;
		padding: 16px 18px;
	}

	.ask {
		border-color: var(--room);
		box-shadow: inset 0 4px 0 var(--room);
	}

	.head {
		display: flex;
		gap: 10px;
		align-items: baseline;
		justify-content: space-between;
	}

	.n {
		font-size: calc(0.9rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.buttons .btn {
		text-decoration: none;
	}

	.link {
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
	}

	.link:hover {
		text-decoration: underline;
	}

	.rows {
		display: grid;
		gap: 12px;
	}

	.langs {
		display: grid;
		gap: 8px;
	}

	.bar {
		display: flex;
		gap: 2px;
		height: 8px;
		overflow: hidden;
		border-radius: var(--radius-pill);
	}

	.bar i {
		flex-basis: 0;
		min-width: 3px;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
	}

	.legend li {
		display: inline-flex;
		gap: 6px;
		align-items: center;
	}

	.legend i {
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}
</style>
