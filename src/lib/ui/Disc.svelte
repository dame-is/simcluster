<script lang="ts">
	import { untrack } from 'svelte';
	import { faceFor, wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { statusLine } from '#lib/data/status.ts';
	import { inkColor, inkFor, initials, onInk } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import { opens } from '#lib/directory/peek.svelte.ts';

	/**
	 * Someone as a disc: their picture when one is known, otherwise their
	 * initials on a colour of their own, which stays under the picture until it
	 * has loaded. Given a `person` it is someone who is around now (ringed for
	 * you, and the ring dashed when you have hidden where you are; faded for
	 * someone who has the site open but is looking elsewhere); given an
	 * `author` it is whoever wrote something, with the `picture` the page gives
	 * or their face as the site knows it (src/lib/atproto/faces.svelte.ts),
	 * which it asks for.
	 *
	 * Someone around who has a status (src/lib/data/status.ts) wears its emoji.
	 * A list that writes the status out beside the disc (PersonName.svelte)
	 * leaves it off (`badge` false).
	 *
	 * With `peek`, a press on the disc opens the person's card
	 * (src/lib/directory/Peek.svelte). Only beside a name that does that too:
	 * the disc is then left out of the keys' way and what a screen reader
	 * reads, so the name is said once and pressed once.
	 */
	let {
		person,
		author,
		picture: given,
		size = 28,
		badge = true,
		peek = false
	}: {
		person?: Person;
		author?: Author;
		picture?: string;
		size?: number;
		badge?: boolean;
		peek?: boolean;
	} = $props();

	const name = $derived(person ? nameOf(person) : (author?.name ?? ''));
	const letters = $derived(initials(person ? person.name : (author?.name ?? '')));
	const ink = $derived(person?.ink ?? inkFor(author?.id ?? ''));
	const you = $derived(person ? person.you : !!author && author.id === store.me?.id);
	const hidden = $derived(!!person?.you && !!person.hidden);
	/** Around, with the site open, but not looking at it (src/lib/data/presence.svelte.ts). */
	const away = $derived(!!person && !person.you && person.away !== null);
	const status = $derived(badge ? (person?.status ?? null) : null);
	const label = $derived(
		`${name}${you ? (hidden ? ' (you, hidden)' : ' (you)') : away ? ' (looking elsewhere)' : ''}${status ? `: ${statusLine(status)}` : ''}`
	);
	const did = $derived(peek ? (person?.did ?? author?.id ?? null) : null);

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

<svelte:element
	this={did ? 'button' : 'span'}
	type={did ? 'button' : undefined}
	tabindex={did ? -1 : undefined}
	aria-hidden={did ? 'true' : undefined}
	{@attach did && opens(did, name)}
	class="disc"
	data-you={(person && you) || undefined}
	data-hidden={hidden || undefined}
	data-away={away || undefined}
	data-badge={status ? true : undefined}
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
	{#if status}
		<span class="badge" aria-hidden="true">{status.emoji}</span>
	{/if}
	<span class="sr-only">{label}</span>
</svelte:element>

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

	/* Pressed for their card: a disc still, with nothing of a button's own about it. */
	button.disc {
		padding: 0;
		font-family: inherit;
		border: 0;
		cursor: pointer;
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
	.disc[data-hidden] > span[aria-hidden]:not(.badge) {
		opacity: 0.55;
	}

	/*
	 * Looking elsewhere: the disc is washed out towards the paper behind it, so it reads as
	 * someone who is there but turned away. Their status, if they wear one, stays as it is.
	 */
	.disc[data-away] {
		color: color-mix(in srgb, var(--on) 60%, transparent);
		background: color-mix(in srgb, var(--c) 38%, var(--behind, var(--bg-elevated)));
	}

	.disc[data-away] img {
		opacity: 0.42;
		filter: grayscale(0.7);
	}

	/* A status: its emoji on a small round of the paper behind, over the disc's lower right edge. */
	.disc[data-badge] {
		overflow: visible;
	}

	.disc[data-badge] img {
		border-radius: 50%;
	}

	.badge {
		--b: max(15px, calc(var(--s) * 0.56));
		position: absolute;
		right: calc(var(--b) * -0.3);
		bottom: calc(var(--b) * -0.3);
		display: grid;
		place-items: center;
		width: var(--b);
		height: var(--b);
		font-size: calc(var(--b) * 0.7);
		font-weight: 400;
		line-height: 1;
		letter-spacing: 0;
		background: var(--behind, var(--bg-elevated));
		border-radius: 50%;
		box-shadow: 0 0 0 1px var(--border-subtle);
	}
</style>
