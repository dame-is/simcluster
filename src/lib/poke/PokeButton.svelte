<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { pokes } from './poke.svelte.ts';

	/**
	 * The button that pokes someone who is around (./poke.ts): on their ID
	 * card on Home (src/lib/floor/PresenceCard.svelte), and beside their name
	 * in a room's list of who is here (src/lib/floor/HereNow.svelte). Once
	 * pressed it says Poked and rests for five minutes, on every device the
	 * member is signed in on, since it goes by the poke itself.
	 *
	 * Nothing is drawn for yourself. For someone who has asked not to be
	 * poked, the card says so (`says`), and a list draws nothing.
	 */
	let {
		person,
		small = false,
		says = false
	}: {
		person: Person;
		/** In a list: the smaller size, and nothing at all where there is no button. */
		small?: boolean;
		/** Say that this person takes no pokes, where they don't. */
		says?: boolean;
	} = $props();

	const can = $derived(pokes.can(person));
</script>

{#if person.you}
	<!-- Nobody pokes themselves. -->
{:else if can === 'no'}
	{#if says}<span class="none small">Not taking pokes</span>{/if}
{:else}
	<button
		class="btn poke"
		data-size={small ? 'small' : undefined}
		type="button"
		disabled={can === 'resting'}
		title={can === 'resting'
			? 'You can poke them again in a few minutes'
			: person.away !== null
				? 'They have the site open and are looking elsewhere: a poke calls them back'
				: 'Get their attention'}
		onclick={() => pokes.send(person.did)}
	>
		<span class="hand" aria-hidden="true">👉</span>
		{can === 'resting' ? 'Poked' : 'Poke'}
		<span class="sr-only">{nameOf(person)}</span>
	</button>
{/if}

<style>
	.poke {
		flex: none;
		gap: 6px;
	}

	.hand {
		font-size: 0.95em;
		line-height: 1;
	}

	.none {
		align-self: center;
		color: var(--text-secondary);
	}
</style>
