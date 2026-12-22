<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { handleOf, nameOf } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { pathOf, seek } from '#lib/floor/seek.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { play } from '#lib/ui/motion.ts';
	import { callAttention, pokeTag } from './attention.ts';
	import { pokeLine } from './poke.ts';
	import { pokes } from './poke.svelte.ts';

	/**
	 * Someone has poked you (./poke.ts): a card wherever you are on the site,
	 * with who it was and where they are now, and what to do about it. Poke
	 * them back, go to where they are, or put the card away: each answers the
	 * poke. One person's poke shows at a time, the latest; the others wait
	 * behind it.
	 *
	 * If the tab isn't being looked at when the poke comes, its title says so
	 * and, where the site may, the system shows a notification
	 * (./attention.ts).
	 *
	 * Drawn by src/lib/ui/SignedIn.svelte, for a member, under any call to a
	 * channel (src/lib/talk/Summons.svelte).
	 */

	const knock = $derived(pokes.waiting.at(-1) ?? null);
	const by = $derived(knock ? { id: knock.by, name: nameOf(knock.by) } : null);
	/** Whoever poked, if they show as around, and where. Someone who hides where they are doesn't. */
	const person = $derived(
		knock ? (presence.people.find((p) => !p.you && p.did === knock.by) ?? null) : null
	);
	const room = $derived(person ? (roomById(person.place) ?? null) : null);
	const elsewhere = $derived(!!person && person.place !== presence.place);
	const back = $derived(!!person && pokes.can(person) === 'yes');
	const more = $derived(pokes.waiting.length - 1);
	/** How long ago, for one found waiting on coming back to the tab. */
	const ago = $derived(knock ? timeAgo(knock.at, clock.now) : 'just now');

	let card = $state<HTMLElement>();

	$effect(() => pokes.start());

	// Each new poke knocks once, and calls for whoever isn't looking.
	let knocked = '';
	$effect(() => {
		const id = knock?.id ?? '';
		if (!id || id === knocked || !card) return;
		knocked = id;
		untrack(() => {
			if (!knock) return;
			const handle = handleOf(knock.by);
			void callAttention(pokeLine(handle ? `@${handle}` : nameOf(knock.by)), pokeTag(knock.by));
		});
		play(
			card.querySelector('.who'),
			[
				{ transform: 'none' },
				{ transform: 'translateX(-5px) rotate(-8deg)' },
				{ transform: 'translateX(4px) rotate(6deg)' },
				{ transform: 'translateX(-2px) rotate(-3deg)' },
				{ transform: 'none' }
			],
			{ duration: 520, delay: 260, easing: 'ease-out' }
		);
	});

	function pokeBack() {
		if (!knock) return;
		const to = knock.by;
		pokes.answer(to);
		pokes.send(to);
	}
</script>

<div class="poked-anchor" aria-live="assertive">
	{#if knock && by}
		<section
			class="poked"
			aria-label="Poked by {by.name || 'someone'}"
			bind:this={card}
			style:--room={room?.color}
		>
			<div class="who" aria-hidden="true">
				<Disc author={by} size={34} />
			</div>
			<div class="words">
				<p class="title">
					<strong>{by.name || 'Someone'}</strong> poked you{ago === 'just now' ? '' : `, ${ago}`}
				</p>
				<p class="where small">
					{#if !person}
						They’re not around just now.
					{:else if !elsewhere}
						They’re here with you{room ? `, in ${room.name}` : ''}.
					{:else if room}
						They’re in {room.name}.
					{:else}
						They’re between rooms, on Home.
					{/if}
					{#if more > 0}
						{more === 1 ? 'One more poke is' : `${more} more pokes are`} waiting.
					{/if}
				</p>
				<div class="acts">
					{#if person && elsewhere}
						<a
							class="btn"
							data-kind="primary"
							data-size="small"
							href={resolve(pathOf(person.place))}
							onclick={() => {
								seek.find(person.did);
								pokes.answer(person.did);
							}}
						>
							Go to {room ? room.name : 'Home'}
						</a>
					{/if}
					{#if back}
						<button
							class="btn"
							data-kind={person && elsewhere ? undefined : 'primary'}
							data-size="small"
							type="button"
							onclick={pokeBack}
						>
							Poke back
						</button>
					{/if}
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => pokes.answer(knock.by)}
					>
						{back || (person && elsewhere) ? 'Not now' : 'OK'}
					</button>
				</div>
			</div>
		</section>
	{/if}
</div>

<style>
	/* Placed by what holds it (src/lib/ui/SignedIn.svelte), which lets presses through where no card is. */
	.poked-anchor {
		pointer-events: none;
	}

	.poked {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 14px;
		padding: 14px 16px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--room, var(--border-strong));
		border-left-width: 6px;
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		pointer-events: auto;
		animation: poked-in var(--motion-panel) var(--ease-soft);
	}

	@keyframes poked-in {
		from {
			opacity: 0;
			transform: translateY(-16px);
		}
	}

	.who {
		display: flex;
		align-self: start;
		transform-origin: 50% 90%;
	}

	.words {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.title {
		margin: 0;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.where {
		margin: 0;
		color: var(--text-secondary);
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 6px;
	}

	@media (prefers-reduced-motion: reduce) {
		.poked {
			animation: none;
		}
	}
</style>
