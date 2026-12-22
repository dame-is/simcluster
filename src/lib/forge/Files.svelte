<script lang="ts" module>
	/** How many rows the bones draw while a folder is read. */
	const ROWS = [62, 48, 70, 40, 56, 66, 44];
</script>

<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { isFolder, isLink, isSubmodule, join, messageOf, sortEntries } from './code.ts';
	import Crumbs from './Crumbs.svelte';
	import { forge } from './forge.svelte.ts';
	import { forgeHref, githubAt, tangledAt } from './link.ts';

	/**
	 * A folder of the repository: folders first, then files, each with the
	 * last change that touched it and when. A folder or file opens here, a
	 * level down from the room's front. On the front (`path` ''), it is the
	 * top of the repository, under a heading rather than a path. At its head
	 * are links to the same folder on tangled.org and on GitHub.
	 */
	let { path }: { path: string } = $props();

	const tree = $derived(forge.tree(path));
</script>

<section class="files" aria-labelledby="files-title">
	<div class="head">
		{#if path}
			<h3 id="files-title" class="sr-only">The folder {path}</h3>
			<Crumbs {path} />
		{:else}
			<h3 id="files-title">The code</h3>
		{/if}
		<div class="out small">
			<a href={tangledAt(forge.ref).tree(path)} target="_blank" rel="noopener noreferrer">
				On tangled.org
			</a>
			<a href={githubAt(forge.ref).tree(path)} target="_blank" rel="noopener noreferrer">
				On GitHub
			</a>
		</div>
	</div>

	<Skeleton of={tree} label="Reading the folder…">
		{#snippet bones()}
			<ul class="list card" aria-hidden="true">
				{#each ROWS as w, i (i)}
					<li class="row">
						<i class="bone" data-shape="block" style:--bone-w="16px" style:--bone-h="16px"></i>
						<i class="bone" style:--bone-w="{w}%"></i>
						<i class="bone small" style:--bone-w="4em"></i>
					</li>
				{/each}
			</ul>
		{/snippet}
		{#snippet failed()}
			<p class="card problem" role="alert">
				The knot that keeps the code didn’t send this folder. It may be down or busy, or the folder
				may have moved.
				<button class="btn" data-size="small" type="button" onclick={() => forge.retry()}>
					Try again
				</button>
				<a href={forgeHref({ view: 'front' })}>Back to the top</a>
			</p>
		{/snippet}
		{#snippet children(read)}
			{const entries = $derived(sortEntries(read.entries))}
			<ul class="list card">
				{#if path}
					<li class="row up">
						<span class="glyph" aria-hidden="true">↰</span>
						<a href={forgeHref({ view: 'tree', path: path.split('/').slice(0, -1).join('/') })}>
							..
						</a>
						<span></span>
					</li>
				{/if}
				{#each entries as entry (entry.name)}
					{const at = $derived(join(path, entry.name))}
					{const when = $derived(Date.parse(entry.lastCommit?.committer?.when ?? ''))}
					<li class="row">
						<span class="glyph" data-folder={isFolder(entry) || undefined} aria-hidden="true">
							{#if isFolder(entry)}
								<svg viewBox="0 0 16 16" width="16" height="16">
									<path d="M1.5 3.5h4.2l1.6 1.6h7.2v8.4h-13z" fill="currentColor" />
								</svg>
							{:else}
								<svg viewBox="0 0 16 16" width="16" height="16">
									<path
										d="M3.5 1.5h6l3 3v10h-9z M9.5 1.5v3h3"
										fill="none"
										stroke="currentColor"
										stroke-width="1.3"
										stroke-linejoin="round"
									/>
								</svg>
							{/if}
						</span>
						{#if isSubmodule(entry)}
							<span class="name">
								{entry.name} <span class="muted small">(another repository)</span>
							</span>
						{:else}
							<a
								class="name"
								href={forgeHref(
									isFolder(entry) ? { view: 'tree', path: at } : { view: 'blob', path: at }
								)}
							>
								{entry.name}{#if isLink(entry)}<span class="muted small"> (a link)</span>{/if}
							</a>
						{/if}
						<span class="last small muted">
							{#if entry.lastCommit}
								<span class="msg">{messageOf(entry.lastCommit.message).title}</span>
								{#if Number.isFinite(when)}
									<time class="mono" datetime={new Date(when).toISOString()}>
										{timeAgo(when, clock.now)}
									</time>
								{/if}
							{/if}
						</span>
					</li>
				{:else}
					<li class="row empty muted">Nothing in this folder.</li>
				{/each}
			</ul>
		{/snippet}
	</Skeleton>
</section>

<style>
	.files {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: baseline;
		justify-content: space-between;
	}

	.out {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
	}

	.list {
		display: grid;
		padding: 0;
		overflow: hidden;
	}

	.row {
		display: grid;
		grid-template-columns: 18px minmax(8em, 0.9fr) minmax(0, 1.4fr);
		gap: 12px;
		align-items: center;
		min-height: var(--cell);
		padding: 6px 14px;
		border-top: 1px solid var(--border-subtle);
	}

	.row:first-child {
		border-top: none;
	}

	.glyph {
		display: grid;
		place-items: center;
		color: var(--text-tertiary);
	}

	.glyph[data-folder] {
		color: var(--room);
	}

	.name {
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 600;
	}

	.up a {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
	}

	.last {
		display: flex;
		gap: 10px;
		justify-content: space-between;
		min-width: 0;
	}

	.msg {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.last time {
		flex: none;
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.empty {
		display: block;
	}

	.problem {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		padding: 16px;
		border-color: var(--danger-border);
	}

	@media (max-width: 760px) {
		.row {
			grid-template-columns: 18px minmax(0, 1fr) auto;
		}

		.msg {
			display: none;
		}
	}
</style>
