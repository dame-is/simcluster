<script lang="ts">
	import { untrack } from 'svelte';
	import { faceFor, wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { inkColor, inkFor, initials, onInk } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';

	/**
	 * Someone as a disc: their picture when one is known, otherwise their
	 * initials on a colour of their own. Given a `person` it is someone who
	 * is around now (ringed for you, and the ring dashed when you have
	 * hidden where you are); given an `author` it is whoever wrote something,
	 * with the `picture` the page gives, or else their face as the site
	 * knows it (src/lib/atproto/faces.svelte.ts), which it asks for.
	 *
	 * The colour stays under the picture, so a picture still on its way, or
	 * one that will not load, shows as the disc it would have been.
	 */
	let {
		person,
		author,
		picture: given,
		size = 28
	}: { person?: Person; author?: Author; picture?: string; size?: number } = $props();

	const name = $derived(person ? nameOf(person) : (author?.name ?? ''));
	const letters = $derived(initials(person ? person.name : (author?.name ?? '')));
	const ink = $derived(person?.ink ?? inkFor(author?.id ?? ''));
	const you = $derived(person ? person.you : !!author && author.id === store.me?.id);
	const hidden = $derived(!!person?.you && !!person.hidden);
	const label = $derived(`${name}${you ? (hidden ? ' (you, hidden)' : ' (you)') : ''}`);

	// An author's face is read once a visit; yours comes with your sign-in, so it is not asked for here.
	$effect(() => {
		const id = author?.id;
		if (!id || given || you) return;
		untrack(() => wantFaces([id]));
	});

	// A picture that fails to load falls back to the initials.
	let broken = $state<string>();
	const picture = $derived.by(() => {
		const src = person?.avatar ?? given ?? (author ? faceFor(author.id)?.avatar : undefined);
		return src && src !== broken ? src : undefined;
	});
</script>

<span
	class="disc"
	data-you={(person && you) || undefined}
	data-hidden={hidden || undefined}
	style:--c={inkColor(ink)}
	style:--on={onInk(ink)}
	style:--s="{size}px"
	title={label}
>
	{#if picture}
		<img
			src={picture}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			onerror={() => (broken = picture)}
		/>
	{:else}
		<span aria-hidden="true">{letters}</span>
	{/if}
	<span class="sr-only">{label}</span>
</span>

<style>
	.disc {
		position: relative;
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--s);
		height: var(--s);
		overflow: hidden;
		font-size: calc(var(--s) * 0.38);
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.01em;
		color: var(--on);
		background: var(--c);
		border-radius: 50%;
		user-select: none;
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	/* The ring sits outside the disc, so it is drawn by a shadow rather than cut off with the picture. */
	.disc[data-you] {
		overflow: visible;
		box-shadow:
			0 0 0 2px var(--bg-elevated),
			0 0 0 3.5px var(--text-primary);
	}

	.disc[data-you] img {
		border-radius: 50%;
	}

	/* Hidden: only you see this disc, so it is drawn as a sketch of itself. */
	.disc[data-hidden] {
		box-shadow: 0 0 0 2px var(--bg-elevated);
		outline: 1.5px dashed var(--text-secondary);
		outline-offset: 2px;
	}

	.disc[data-hidden] img,
	.disc[data-hidden] > span[aria-hidden] {
		opacity: 0.55;
	}
</style>
