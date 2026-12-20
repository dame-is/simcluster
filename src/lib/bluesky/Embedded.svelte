<script lang="ts">
	import { hostOf, timeAgo } from '#lib/data/text.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import type { Card, Embeddable } from './remote.ts';

	/**
	 * What goes under a post's words, as the composer shows it: a link card,
	 * or a post, feed, list or starter pack embedded. With `onremove`, it has
	 * a button to take it away.
	 */
	let {
		card = null,
		record = null,
		onremove,
		removeLabel = 'Take this away'
	}: {
		card?: Card | null;
		record?: Embeddable | null;
		onremove?: () => void;
		removeLabel?: string;
	} = $props();

	const KIND_NAMES = { feed: 'Feed', list: 'List', pack: 'Starter pack' } as const;
	const nameOf = (a: { displayName?: string; handle: string }) => a.displayName ?? a.handle;
</script>

{#snippet drop()}
	{#if onremove}
		<button class="btn drop" data-size="small" type="button" onclick={onremove}>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
			</svg>
			<span class="sr-only">{removeLabel}</span>
		</button>
	{/if}
{/snippet}

{#if card}
	<div class="embed card-embed">
		{#if card.image}
			<img class="thumb" src={card.image} alt="" loading="lazy" />
		{/if}
		<div class="embed-text">
			<span class="mono muted host">{hostOf(card.uri)}</span>
			{#if card.title}<strong class="title">{card.title}</strong>{/if}
			{#if card.description}<span class="small desc">{card.description}</span>{/if}
		</div>
		{@render drop()}
	</div>
{:else if record?.kind === 'post'}
	<div class="embed quote" data-removable={!!onremove || undefined}>
		<div class="by">
			<Avatar
				did={record.author.did}
				name={nameOf(record.author)}
				src={record.author.avatar}
				size={20}
				small
			/>
			<strong class="by-name">{nameOf(record.author)}</strong>
			<span class="mono muted">@{record.author.handle}</span>
			{#if record.at}
				<span class="mono muted">· {timeAgo(Date.parse(record.at), Date.now())}</span>
			{/if}
		</div>
		{#if record.text}<p class="quote-text small">{record.text}</p>{/if}
		{#if record.images.length}
			<div class="quote-pics">
				{#each record.images.slice(0, 4) as image, i (i)}
					<img src={image.thumb} alt={image.alt} loading="lazy" />
				{/each}
			</div>
		{/if}
		{@render drop()}
	</div>
{:else if record}
	<div class="embed quote thing" data-removable={!!onremove || undefined}>
		<div class="thing-head">
			{#if record.avatar}
				<img class="thing-pic" src={record.avatar} alt="" loading="lazy" />
			{:else}
				<span class="thing-pic" aria-hidden="true"></span>
			{/if}
			<span class="thing-text">
				<strong class="by-name">{record.name || KIND_NAMES[record.kind]}</strong>
				<span class="small muted">
					{KIND_NAMES[record.kind]} by
					<span class="mono">@{record.creator.handle}</span>
				</span>
			</span>
		</div>
		{#if record.description}<p class="quote-text small">{record.description}</p>{/if}
		{@render drop()}
	</div>
{/if}

<style>
	.embed {
		position: relative;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		background: var(--surface-subtle);
	}

	.card-embed {
		display: grid;
		overflow: hidden;
	}

	.thumb {
		display: block;
		width: 100%;
		aspect-ratio: 1.91;
		max-height: 200px;
		object-fit: cover;
		background: var(--bg-tertiary);
		border-bottom: 1px solid var(--border-medium);
	}

	.embed-text {
		display: grid;
		gap: 2px;
		padding: 10px 14px 12px;
		min-width: 0;
	}

	.host {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.title,
	.by-name {
		font-weight: 600;
		line-height: 1.3;
	}

	.desc,
	.quote-text {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		color: var(--text-secondary);
	}

	.desc {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.quote {
		display: grid;
		gap: 6px;
		padding: 12px 14px;
	}

	.quote[data-removable] {
		padding-right: 48px;
	}

	.by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		min-width: 0;
	}

	.by .mono {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.quote-text {
		-webkit-line-clamp: 4;
		line-clamp: 4;
		white-space: pre-wrap;
	}

	.quote-pics {
		display: flex;
		gap: 4px;
	}

	.quote-pics img {
		width: 56px;
		height: 56px;
		object-fit: cover;
		border-radius: var(--radius-control);
		background: var(--bg-tertiary);
	}

	.thing-head {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.thing-pic {
		flex: none;
		width: 36px;
		height: 36px;
		object-fit: cover;
		border-radius: var(--radius-control);
		background: var(--bg-tertiary);
	}

	.thing-text {
		display: grid;
		min-width: 0;
	}

	.thing-text .mono {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.drop {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 32px;
		margin: 0;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
	}
</style>
