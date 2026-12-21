<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { play } from '#lib/ui/motion.ts';
	import { summons } from './summons.svelte.ts';

	/**
	 * Someone has called you to the chat (`@@handle`, ./summons.ts): a card
	 * wherever you are on the site, in the chat's ink, with who is calling
	 * and what they said, the way there, and Not now. Going to the chat
	 * answers it, whichever way you get there, and so does Not now. Several
	 * people calling come together on one card.
	 *
	 * Drawn by the layout, for a member. It comes down from the top of the
	 * window and gives a small knock as it lands, unless less motion is
	 * asked for, and a screen reader is told at once.
	 */

	const chat = roomById('chat')!;
	const here = $derived(presence.place === 'chat');
	const waiting = $derived(summons.waiting);
	const callers = $derived([...new Map(waiting.map((line) => [line.by.id, line.by])).values()]);
	const latest = $derived(waiting.at(-1) ?? null);

	const who = $derived.by(() => {
		const names = callers.map((by) => by.name).reverse();
		if (names.length <= 2) return names.join(' and ');
		return `${names[0]}, ${names[1]} and ${names.length - 2 === 1 ? 'one other' : `${names.length - 2} others`}`;
	});

	let card = $state<HTMLElement>();

	$effect(() => summons.start());

	// In the chat already, or arriving there: every call waiting is answered.
	$effect(() => {
		if (here && waiting.length) untrack(() => summons.answer());
	});

	// Each new call knocks, once.
	let knocked = '';
	$effect(() => {
		const id = latest?.id ?? '';
		if (!id || id === knocked || !card) return;
		knocked = id;
		play(
			card.querySelector('.callers'),
			[
				{ transform: 'none' },
				{ transform: 'rotate(-9deg)' },
				{ transform: 'rotate(7deg)' },
				{ transform: 'rotate(-4deg)' },
				{ transform: 'none' }
			],
			{ duration: 520, delay: 260, easing: 'ease-out' }
		);
	});

	function go() {
		summons.answer();
		void goto(resolve('/chat'));
	}
</script>

<div class="summons-anchor" aria-live="assertive">
	{#if latest && !here}
		<section
			class="summons"
			aria-label="Called to the chat"
			bind:this={card}
			style:--room={chat.color}
			style:--on-room={chat.on}
		>
			<div class="callers" aria-hidden="true">
				{#each callers.slice(-3).reverse() as by (by.id)}
					<Disc author={by} size={34} />
				{/each}
			</div>
			<div class="words">
				<p class="title">
					<strong>{who}</strong>
					{callers.length === 1 ? 'is' : 'are'} calling you to the chat
				</p>
				<p class="said small">“{snippet(latest.text, 120)}”</p>
				<div class="acts">
					<button class="btn" data-kind="primary" data-size="small" type="button" onclick={go}>
						Go to the chat
					</button>
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => summons.answer()}
					>
						Not now
					</button>
				</div>
			</div>
		</section>
	{/if}
</div>

<style>
	.summons-anchor {
		position: fixed;
		top: calc(var(--bar-h) + var(--inset-top) + 8px);
		left: 50%;
		z-index: 45;
		width: min(420px, calc(100vw - 24px));
		translate: -50% 0;
		pointer-events: none;
	}

	.summons {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 14px;
		padding: 14px 16px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--room);
		border-left-width: 6px;
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		pointer-events: auto;
		animation: summons-in var(--motion-panel) var(--ease-soft);
	}

	@keyframes summons-in {
		from {
			opacity: 0;
			transform: translateY(-16px);
		}
	}

	.callers {
		display: flex;
		align-self: start;
		transform-origin: 50% 90%;
	}

	.callers > :global(*:not(:first-child)) {
		margin-left: -12px;
	}

	.words {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.title {
		margin: 0;
		line-height: 1.3;
	}

	.said {
		margin: 0;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 6px;
	}

	@media (prefers-reduced-motion: reduce) {
		.summons {
			animation: none;
		}
	}

	@media (max-width: 760px) {
		.summons-anchor {
			top: calc(var(--inset-top) + 8px);
		}
	}
</style>
