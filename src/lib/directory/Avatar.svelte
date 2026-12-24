<script lang="ts" module>
	/** Pictures that have loaded this visit. Shown again, they are simply there, with no bone first. */
	const seen = new Set<string>();
</script>

<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from '#lib/ui/motion.ts';
	import { inkColor, inkFor, initials, onInk } from '#lib/data/text.ts';
	import { thumb } from './profiles.svelte.ts';

	/**
	 * A person's picture, or a disc with their initials in a colour of their
	 * own when they have none (or ask not to be shown). On a card it is a
	 * `photo`: squared off, the way one sits on an ID.
	 *
	 * Until it is known which, and while a picture is on its way, it is a
	 * bone: `pending` says nothing is known about them yet. What arrives
	 * fades in where the bone was.
	 */
	let {
		did,
		name,
		src,
		size = 40,
		small = true,
		shape = 'disc',
		pending = false
	}: {
		did: string;
		name: string;
		src?: string;
		size?: number;
		small?: boolean;
		shape?: 'disc' | 'photo';
		/** Whether their profile is still being read. */
		pending?: boolean;
	} = $props();

	// A picture that fails to load falls back to the disc.
	let broken = $state<string>();
	let loaded = $state<string>();
	const url = $derived(small ? thumb(src) : src);
	const picture = $derived(url && broken !== url ? url : undefined);
	const ink = $derived(inkFor(did));
	const waiting = $derived(pending || (!!picture && loaded !== picture && !seen.has(picture)));

	const swap = () => (prefersReducedMotion.current ? 0 : 220);

	function arrived(url: string) {
		seen.add(url);
		loaded = url;
	}
</script>

<span
	class="avatar"
	data-shape={shape}
	data-shows={pending ? undefined : picture ? 'picture' : 'initials'}
	style:--size="{size}px"
	style:--tint={inkColor(ink)}
	style:--on={onInk(ink)}
>
	{#if !pending}
		{#if picture}
			<img
				src={picture}
				alt=""
				width={size}
				height={size}
				loading="lazy"
				decoding="async"
				data-here={waiting ? undefined : ''}
				onload={() => arrived(picture)}
				onerror={() => (broken = picture)}
			/>
		{:else}
			<span class="mono" aria-hidden="true" in:fade={{ duration: swap() }}>{initials(name)}</span>
		{/if}
	{/if}
	{#if waiting}
		<!--
		  Swept while the profile is on its way, as the name beside it is. Once
		  only the picture is left it stands still: a picture below the fold is
		  not fetched until it is scrolled to, which may be never.
		-->
		<i
			class="bone"
			data-still={pending ? undefined : ''}
			aria-hidden="true"
			out:fade={{ duration: swap() }}
		></i>
	{/if}
</span>

<style>
	/* The picture, the initials and the bone stand in the one place. */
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
		border-radius: 50%;
		transition: background-color var(--motion-panel) var(--ease-soft);
	}

	.avatar > * {
		grid-area: 1 / 1;
	}

	.avatar[data-shape='photo'] {
		border-radius: var(--radius-card);
	}

	/* The bone fills whatever shape the avatar is, which cuts it to that shape. */
	.bone {
		width: 100%;
		height: 100%;
		margin: 0;
		border-radius: 0;
	}

	.avatar[data-shows='initials'] {
		background: var(--tint);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		background: var(--bg-tertiary);
		opacity: 0;
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	img[data-here] {
		opacity: 1;
	}
</style>
