<script lang="ts">
	import { onMount } from 'svelte';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import FileView from './FileView.svelte';
	import Files from './Files.svelte';
	import { forge } from './forge.svelte.ts';
	import History from './History.svelte';
	import IssueForm from './IssueForm.svelte';
	import IssueList from './IssueList.svelte';
	import IssueView from './IssueView.svelte';
	import { forgeHref, tangledAt } from './link.ts';
	import Side from './Side.svelte';
	import Tabs from './Tabs.svelte';
	import { tabOf, type Where } from './where.ts';
	import WaysIn from './WaysIn.svelte';

	/**
	 * The room's inside: the site's own code as it is on Tangled, the latest
	 * changes, the issues, and the ways to help. Everything is read in the
	 * browser from Tangled's index and the knot that keeps the repository
	 * (./tangled.ts), and nothing needs a sign-in but filing an issue.
	 *
	 * The address says what is open (./where.ts): the front, a folder, a
	 * file, every change, the issues, one issue, or the form for a new one.
	 * Beside it, in a wide window, are the way to report or suggest, the open
	 * issues and the latest changes (./Side.svelte). On a phone those come
	 * after the page, two tabs at its head go between the code and every
	 * change (./Tabs.svelte), and the dock has a button for the form.
	 */
	let { where }: { where: Where } = $props();

	onMount(() => {
		forge.enter().catch(() => {});
	});

	/** Where the dock's button says the problem or idea is from: the file open, else nothing. */
	const about = $derived(where.view === 'blob' ? where.path : null);
	const writing = $derived(where.view === 'new');
	/** The way back to the front on a phone, from the places the tabs aren't on: the issues and the form. */
	const front = forgeHref({ view: 'front' });
</script>

{#if display.phone}<Tabs {where} />{/if}

<div class="room-forge" data-view={where.view}>
	<div class="main">
		{#if forge.status === 'failed'}
			<div class="card failed" role="alert">
				<p>{forge.problem}</p>
				<div class="row">
					<button class="btn" type="button" onclick={() => forge.retry()}>Try again</button>
					{#if tangledAt(forge.ref).repo}
						<a
							class="btn"
							href={tangledAt(forge.ref).repo}
							target="_blank"
							rel="noopener noreferrer"
						>
							Open it on tangled.org
						</a>
					{/if}
				</div>
			</div>
		{/if}

		{#if where.view === 'front'}
			<Files path="" />
			<WaysIn />
		{:else if where.view === 'tree'}
			<Files path={where.path} />
		{:else if where.view === 'blob'}
			<FileView path={where.path} />
		{:else if where.view === 'commits'}
			<History />
		{:else if where.view === 'issues'}
			<IssueList state={where.state} />
		{:else if where.view === 'issue'}
			<IssueView key={where.key} />
		{:else if where.view === 'new'}
			<IssueForm kind={where.kind} about={where.about} from={where.from} />
		{/if}
	</div>

	{#if !writing || !display.phone}
		<aside class="side" {@attach fades}>
			<Side {where} />
		</aside>
	{/if}
</div>

{#if display.phone}
	<DockTools label="Code tools">
		<div class="dock">
			{#if !tabOf(where)}
				<a class="btn" data-size="small" href={front}>The code</a>
			{/if}
			{#if !writing}
				<a
					class="btn"
					data-size="small"
					href={forgeHref({ view: 'new', kind: 'problem', about, from: null })}
				>
					Report or suggest
				</a>
			{/if}
			<a class="btn" data-size="small" href={forgeHref({ view: 'issues', state: 'open' })}>
				Issues
			</a>
		</div>
	</DockTools>
{/if}

<style>
	.room-forge {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.main {
		display: grid;
		gap: var(--cell);
		align-content: start;
		min-width: 0;
	}

	/* Beside the room: it stays in view down a long file, and scrolls by itself in a short window. */
	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 20px;
		align-content: start;
		max-height: calc(100dvh - var(--room-top) - var(--cell) - var(--player-space));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	@media (max-width: 760px) {
		.room-forge {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			position: static;
			max-height: none;
			overflow: visible;
			margin-top: var(--cell);
		}
	}

	.failed {
		display: grid;
		gap: 12px;
		justify-items: start;
		padding: 16px;
		border-color: var(--danger-border);
	}

	.row,
	.dock {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.row .btn,
	.dock .btn {
		text-decoration: none;
	}
</style>
