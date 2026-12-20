<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { inkColor, inkFor, initials, onInk } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';

	/**
	 * Someone as a disc: their colour, their initials. Given a `person` it is
	 * someone who is around now (ringed for you);
	 * given an `author` it is whoever wrote something.
	 */
	let { person, author, size = 28 }: { person?: Person; author?: Author; size?: number } = $props();

	const name = $derived(person ? nameOf(person) : (author?.name ?? ''));
	const letters = $derived(initials(person ? person.name : (author?.name ?? '')));
	const ink = $derived(person?.ink ?? inkFor(author?.id ?? ''));
	const you = $derived(person ? person.you : !!author && author.id === store.me?.id);
	const label = $derived(`${name}${you ? ' (you)' : ''}`);
</script>

<span
	class="disc"
	data-you={(person && you) || undefined}
	style:--c={inkColor(ink)}
	style:--on={onInk(ink)}
	style:--s="{size}px"
	title={label}
>
	<span aria-hidden="true">{letters}</span>
	<span class="sr-only">{label}</span>
</span>

<style>
	.disc {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--s);
		height: var(--s);
		font-size: calc(var(--s) * 0.38);
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.01em;
		color: var(--on);
		background: var(--c);
		border-radius: 50%;
		user-select: none;
	}

	.disc[data-you] {
		box-shadow:
			0 0 0 2px var(--bg-elevated),
			0 0 0 3.5px var(--text-primary);
	}
</style>
