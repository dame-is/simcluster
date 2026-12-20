<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { colorFor, initials } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';

	/**
	 * Someone as a disc: their colour, their initials. Given a `person` it is
	 * someone who is around now (dashed for a sample member, ringed for you);
	 * given an `author` it is whoever wrote something.
	 */
	let { person, author, size = 28 }: { person?: Person; author?: Author; size?: number } = $props();

	const name = $derived(person ? nameOf(person) : (author?.name ?? ''));
	const letters = $derived(initials(person ? person.name : (author?.name ?? '')));
	const color = $derived(person?.color ?? colorFor(author?.id ?? ''));
	const you = $derived(person ? person.you : !!author && author.id === store.me?.id);
	const label = $derived(
		`${name}${you ? ' (you)' : ''}${person?.sample ? ' (sample member)' : ''}`
	);
</script>

<span
	class="disc"
	data-you={(person && you) || undefined}
	data-sample={person?.sample || undefined}
	style:--c={color}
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
		color: var(--on-disc);
		background: var(--c);
		border-radius: 50%;
		user-select: none;
	}

	.disc[data-sample] {
		color: var(--c);
		background: color-mix(in srgb, var(--c) 14%, var(--bg-elevated));
		outline: 1.5px dashed var(--c);
		outline-offset: -1.5px;
	}

	.disc[data-you] {
		box-shadow:
			0 0 0 2px var(--bg-elevated),
			0 0 0 3.5px var(--text-primary);
	}
</style>
