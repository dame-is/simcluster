<script lang="ts">
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import type { PictureSource } from '#lib/atproto/pictures.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { LinePicture, Message } from '#lib/data/types.ts';
	import { opens } from '#lib/directory/peek.svelte.ts';
	import LinePictures from '#lib/talk/LinePictures.svelte';
	import type { ColibriLine } from './lines.ts';
	import { stretches, type ColibriFacet } from './words.ts';

	/**
	 * What one message of Colibri's says (./ColibriChannel.svelte): its words,
	 * set as its writer had them, what it passes on from another message, its
	 * pictures, and the names of any other files, which are to be had on
	 * Colibri. What was hidden as a spoiler, words or pictures, is covered
	 * until it is pressed.
	 *
	 * Quotes, headings and blocks of code run on in the line here, each marked
	 * in its own way, where Colibri gives them lines of their own.
	 */
	let {
		line,
		pictures: source,
		onopen
	}: {
		line: ColibriLine;
		/** Where the pictures are fetched from. */
		pictures: PictureSource;
		/** Look at these larger, starting from the first. */
		onopen: (pictures: readonly LinePicture[]) => void;
	} = $props();

	/** Whether the reader has chosen to see what was hidden as a spoiler. */
	let shown = $state(false);
	const pictures = $derived(shown ? [...line.pictures, ...line.spoilers] : line.pictures);
	/** The pictures as the site's own chat has them, which is what draws them. */
	const print = $derived<Message>({
		id: line.id,
		by: line.by,
		text: '',
		at: line.at,
		channel: 'chat',
		pictures
	});
</script>

{#snippet words(text: string, facets: readonly ColibriFacet[])}
	<p class="text">
		{#each stretches(text, facets) as { spoiler, pieces }, i (i)}
			{#if spoiler && !shown}
				<button class="spoiler" type="button" onclick={() => (shown = true)}>
					Spoiler<span class="sr-only">. Show it</span>
				</button>
			{:else}
				{#each pieces as piece, j (j)}
					{#if piece.href}
						<a
							class={['link', piece.styles]}
							href={piece.href}
							target="_blank"
							rel="noopener noreferrer nofollow ugc"
						>
							{piece.text}
						</a>
					{:else if piece.did}
						<a
							class={['mention', piece.styles]}
							href={client.profile(piece.did)}
							rel="noopener noreferrer"
							aria-haspopup="dialog"
							data-peek
							data-you={piece.did === store.me?.id || undefined}
							title={handleName(piece.did)}
							{@attach opens(piece.did, handleName(piece.did))}
						>
							{piece.text}
						</a>
					{:else}<span class={piece.styles}>{piece.text}</span>{/if}
				{/each}
			{/if}
		{/each}
	</p>
{/snippet}

{#if line.text.trim()}{@render words(line.text, line.facets)}{/if}
{#if line.forward?.text.trim()}
	<div class="forward">
		<span class="small muted">Passed on from another message</span>
		{@render words(line.forward.text, line.forward.facets)}
	</div>
{/if}
{#if pictures.length}
	<LinePictures message={print} space={source} onopen={() => onopen(pictures)} />
{/if}
{#if line.spoilers.length && !shown}
	<p>
		<button class="spoiler" type="button" onclick={() => (shown = true)}>
			{line.spoilers.length === 1
				? 'A picture hidden as a spoiler'
				: `${line.spoilers.length} pictures hidden as spoilers`}<span class="sr-only">. Show</span>
		</button>
	</p>
{/if}
{#each line.files as name, i (i)}
	<p class="small muted file">{name}, to be opened on Colibri</p>
{/each}
{#if line.edited}<span class="small muted">Edited</span>{/if}

<style>
	.text {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.link {
		color: var(--text-accent);
		text-decoration: underline 1px;
		text-underline-offset: 3px;
	}

	.link:hover {
		text-decoration-thickness: 2px;
	}

	.mention {
		font-weight: 600;
		color: var(--text-accent);
		text-decoration: none;
		border-radius: 3px;
	}

	.mention:hover {
		text-decoration: underline 1px;
		text-underline-offset: 3px;
	}

	.mention[data-you] {
		padding: 0 2px;
		background: color-mix(in srgb, var(--text-accent) 14%, transparent);
	}

	.bold,
	.heading {
		font-weight: 700;
	}

	.italic {
		font-style: italic;
	}

	.underline {
		text-decoration: underline;
	}

	.strikethrough {
		text-decoration: line-through;
	}

	.underline.strikethrough {
		text-decoration: underline line-through;
	}

	.quote {
		color: var(--text-secondary);
	}

	.quote::before {
		content: '';
		display: inline-block;
		width: 3px;
		height: 1em;
		margin-right: 8px;
		vertical-align: -0.15em;
		background: var(--border-strong);
		border-radius: 2px;
	}

	.code,
	.codeblock {
		padding: 1px 4px;
		font-family: var(--font-mono);
		font-size: calc(0.95em * var(--mono-scale));
		letter-spacing: var(--mono-tracking);
		word-spacing: normal;
		background: var(--bg-secondary);
		border-radius: 3px;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}

	.spoiler {
		padding: 0 8px;
		font: inherit;
		font-size: 0.92em;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--bg-secondary);
		border: var(--edge) dashed var(--border-strong);
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.spoiler:hover {
			color: var(--text-primary);
		}
	}

	.forward {
		margin: 2px 0;
		padding-left: 10px;
		border-left: 3px solid var(--border-medium);
	}

	.file {
		overflow-wrap: anywhere;
	}
</style>
