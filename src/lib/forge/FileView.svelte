<script lang="ts" module>
	/** Past this many lines the rest is left to Tangled, so a long file doesn't hold the page up. */
	const MAX_LINES = 5000;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { navigating, page } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { land } from '#lib/talk/landing.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { decodeText, isPicture, linesOf, MAX_SHOWN, messageOf, sizeName } from './code.ts';
	import Crumbs from './Crumbs.svelte';
	import { forge } from './forge.svelte.ts';
	import { forgeHref, githubAt, tangledAt } from './link.ts';
	import { blobUrl } from './tangled.ts';
	import { lineOf } from './where.ts';

	/**
	 * One file: where it is, how big, the last change to it, and what is in
	 * it, line by line with numbers. A number is a link to its line, for
	 * pointing someone at it: the page opens at the line the address names,
	 * and marks it. A picture is drawn. A file that isn't text, or
	 * is too big to show here, says so and opens on Tangled.
	 */
	let { path }: { path: string } = $props();

	const file = $derived(forge.file(path, MAX_SHOWN));
	const name = $derived(path.split('/').at(-1) ?? path);
	/** The line the address names. It is marked from here, since `:target` misses a line that comes after the page. */
	const named = $derived(lineOf(page.url.hash));

	/**
	 * The lines have come. The router goes to the line the address names (or,
	 * going back, to where the page was left) as it sets the page down, and
	 * that does for a file already read. One read just now comes after that,
	 * so it is brought to its line here.
	 */
	function arrived(list: HTMLElement) {
		untrack(() => {
			if (navigating.to || !named) return;
			const line = list.children[named - 1];
			if (line instanceof HTMLElement) void land(line);
		});
	}
</script>

<section class="file" aria-labelledby="file-title">
	<h3 id="file-title" class="sr-only">The file {path}</h3>
	<Crumbs {path} />

	<Skeleton of={file} label="Reading the file…">
		{#snippet bones()}
			<div class="card body" aria-hidden="true">
				<div class="meta-bones"><i class="bone small" style:--bone-w="40%"></i></div>
				{#each [70, 54, 82, 30, 66, 48, 74, 58] as w, i (i)}
					<i class="bone" style:--bone-w="{w}%"></i>
				{/each}
			</div>
		{/snippet}
		{#snippet failed()}
			<p class="card problem" role="alert">
				The knot that keeps the code didn’t send this file. It may be down or busy, or the file may
				have moved or been taken out.
				<button class="btn" data-size="small" type="button" onclick={() => forge.retry()}>
					Try again
				</button>
				<a href={forgeHref({ view: 'front' })}>Back to the top</a>
			</p>
		{/snippet}
		{#snippet children(read)}
			{const text = $derived(read.bytes ? decodeText(read.bytes) : null)}
			{const lines = $derived(text === null ? [] : linesOf(text))}
			{const when = $derived(Date.parse(read.lastCommit?.committer?.when ?? ''))}
			<div class="card body">
				<div class="meta">
					<p class="small">
						<span class="mono">{sizeName(read.size)}</span>
						{#if text !== null}<span class="muted">
								· {lines.length.toLocaleString()}
								{lines.length === 1 ? 'line' : 'lines'}
							</span>{/if}
						{#if read.lastCommit}
							<span class="muted">
								· Last changed {#if Number.isFinite(when)}{timeAgo(when, clock.now)}{/if}:
							</span>
							<a
								href={tangledAt(forge.ref).commit(read.lastCommit.hash)}
								target="_blank"
								rel="noopener noreferrer"
							>
								{messageOf(read.lastCommit.message).title}
							</a>
						{/if}
					</p>
					<div class="links small">
						<a href={tangledAt(forge.ref).blob(path)} target="_blank" rel="noopener noreferrer">
							On tangled.org
						</a>
						<a href={githubAt(forge.ref).blob(path)} target="_blank" rel="noopener noreferrer">
							On GitHub
						</a>
						{#if forge.repo}
							<a
								href={blobUrl(forge.repo, forge.ref, path)}
								target="_blank"
								rel="noopener noreferrer"
							>
								Raw
							</a>
						{/if}
					</div>
				</div>

				{#if isPicture(name) && forge.repo}
					<div class="picture">
						<img src={blobUrl(forge.repo, forge.ref, path)} alt={name} loading="lazy" />
					</div>
				{:else if !read.bytes}
					<p class="note muted">
						This file is too big to show here ({sizeName(read.size)}).
						<a href={tangledAt(forge.ref).blob(path)} target="_blank" rel="noopener noreferrer">
							Open it on tangled.org
						</a>.
					</p>
				{:else if text === null}
					<p class="note muted">
						This file isn’t text, so there are no lines to show.
						<a href={tangledAt(forge.ref).blob(path)} target="_blank" rel="noopener noreferrer">
							Open it on tangled.org
						</a>.
					</p>
				{:else}
					<ol class="code" aria-label="The lines of {name}" {@attach arrived}>
						{#each lines.slice(0, MAX_LINES) as line, i (i)}
							<li id="L{i + 1}" data-at={named === i + 1 || undefined}>
								<a class="n mono" href="#L{i + 1}" aria-label="Line {i + 1}" tabindex="-1">
									{i + 1}
								</a><code>{line || ' '}</code>
							</li>
						{/each}
					</ol>
					{#if lines.length > MAX_LINES}
						<p class="note muted">
							The first {MAX_LINES.toLocaleString()} lines.
							<a href={tangledAt(forge.ref).blob(path)} target="_blank" rel="noopener noreferrer">
								The rest are on tangled.org
							</a>.
						</p>
					{/if}
				{/if}
			</div>
		{/snippet}
	</Skeleton>

	<p class="small muted">
		Something wrong in this file, or an idea for it?
		<a href={forgeHref({ view: 'new', kind: 'problem', about: path, from: null })}>
			Report a problem
		</a>
		or
		<a href={forgeHref({ view: 'new', kind: 'idea', about: path, from: null })}>
			suggest something
		</a>
		about it.
	</p>
</section>

<style>
	.file {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.body {
		display: grid;
		gap: 8px;
		padding: 0;
		overflow: hidden;
	}

	.meta,
	.meta-bones {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		align-items: baseline;
		justify-content: space-between;
		padding: 10px 14px;
		border-bottom: 1px solid var(--border-subtle);
	}

	.meta p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.links {
		display: flex;
		gap: 14px;
	}

	.body > .bone {
		margin: 4px 14px;
	}

	.note {
		padding: 12px 14px 16px;
	}

	.picture {
		display: grid;
		place-items: center;
		padding: 16px;
		background: var(--surface-subtle);
	}

	.picture img {
		max-width: 100%;
		max-height: 70vh;
		image-rendering: auto;
	}

	.code {
		display: grid;
		padding: 4px 0 10px;
		overflow-x: auto;
		font-family: var(--font-mono);
		/* Lined up by the character, so the face's own spacing (src/app.css, --mono-word). */
		word-spacing: normal;
		font-size: calc(0.9rem * var(--mono-scale));
		line-height: 1.55;
		counter-reset: none;
	}

	.code li {
		display: grid;
		grid-template-columns: 4.5em max-content;
		min-width: 100%;
	}

	.code li[data-at] {
		background: color-mix(in srgb, var(--room) 18%, transparent);
	}

	.n {
		padding-right: 14px;
		color: var(--text-faint);
		text-align: right;
		text-decoration: none;
		user-select: none;
	}

	.n:hover {
		color: var(--text-secondary);
	}

	code {
		padding-right: 14px;
		white-space: pre;
		tab-size: 2;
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
