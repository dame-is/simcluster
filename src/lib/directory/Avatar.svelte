<script lang="ts">
	import { inkColor, inkFor, initials, onInk } from '#lib/data/text.ts';
	import { thumb } from './profiles.svelte.ts';

	/**
	 * A person's picture, or a disc with their initials in a colour of their
	 * own until one arrives (or when they have none, or ask not to be shown).
	 * On a card it is a `photo`: squared off, the way one sits on an ID.
	 */
	let {
		did,
		name,
		src,
		size = 40,
		small = true,
		shape = 'disc'
	}: {
		did: string;
		name: string;
		src?: string;
		size?: number;
		small?: boolean;
		shape?: 'disc' | 'photo';
	} = $props();

	// A picture that fails to load falls back to the disc.
	let broken = $state<string>();
	const url = $derived(small ? thumb(src) : src);
	const ink = $derived(inkFor(did));
</script>

<span
	class="avatar"
	data-shape={shape}
	style:--size="{size}px"
	style:--tint={inkColor(ink)}
	style:--on={onInk(ink)}
>
	{#if url && broken !== url}
		<img
			src={url}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			onerror={() => (broken = url)}
		/>
	{:else}
		<span class="mono" aria-hidden="true">{initials(name)}</span>
	{/if}
</span>

<style>
	.avatar {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--size);
		height: var(--size);
		overflow: hidden;
		font-size: calc(var(--size) * 0.3);
		font-weight: 700;
		color: var(--on);
		background: var(--tint);
		border-radius: 50%;
	}

	.avatar[data-shape='photo'] {
		border-radius: var(--radius-card);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		background: var(--bg-tertiary);
	}
</style>
