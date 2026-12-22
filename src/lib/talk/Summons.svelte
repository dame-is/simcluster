<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { play } from '#lib/ui/motion.ts';
	import { channelName, MAIN, roomOf } from './channels.ts';
	import { talk } from './channels.svelte.ts';
	import { summons } from './summons.svelte.ts';

	/**
	 * Someone has called you to a room's channel (`@@handle`, ./summons.ts):
	 * a card wherever you are on the site, in that room's ink, with who is
	 * calling and what they said, the way there, and Not now. The way there
	 * is the chat room for its own channel, and for any other the room, with
	 * its chat open over it (./ChannelPanel.svelte). Reading the channel
	 * answers it, wherever you read it, and so does Not now. Several people
	 * calling to one channel come together on one card; calls to another
	 * channel wait their turn behind it.
	 *
	 * Drawn by the layout, for a member. It comes down from the top of the
	 * window and gives a small knock as it lands, unless less motion is
	 * asked for, and a screen reader is told at once.
	 */

	/** The channel of the latest call, and the calls waiting in it. */
	const channel = $derived(summons.waiting.at(-1)?.channel ?? null);
	const waiting = $derived(summons.waiting.filter((line) => line.channel === channel));
	const room = $derived(channel ? roomOf(channel) : null);
	const here = $derived(channel !== null && talk.viewing === channel);
	/** In the room already, with its chat put away: the way there is only to open it. */
	const inRoom = $derived(channel !== null && channel !== MAIN && presence.place === channel);
	const callers = $derived([...new Map(waiting.map((line) => [line.by.id, line.by])).values()]);
	const latest = $derived(waiting.at(-1) ?? null);

	const who = $derived.by(() => {
		const names = callers.map((by) => by.name).reverse();
		if (names.length <= 2) return names.join(' and ');
		return `${names[0]}, ${names[1]} and ${names.length - 2 === 1 ? 'one other' : `${names.length - 2} others`}`;
	});

	let card = $state<HTMLElement>();

	$effect(() => summons.start());

	// Reading the channel already, or arriving there: every call waiting in it is answered.
	$effect(() => {
		if (here && waiting.length && channel) untrack(() => summons.answer(channel));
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
		if (!channel || !room) return;
		// Answering the call changes all three, so they are read first.
		const [to, path, already] = [channel, room.path, inRoom];
		summons.answer(to);
		if (to === MAIN) return void goto(resolve('/chat'));
		talk.show();
		if (!already) void goto(resolve(path));
	}
</script>

<div class="summons-anchor" aria-live="assertive">
	{#if latest && channel && room && !here}
		<section
			class="summons"
			aria-label="Called to {channelName(channel)}"
			bind:this={card}
			style:--room={room.color}
			style:--on-room={room.on}
		>
			<div class="callers" aria-hidden="true">
				{#each callers.slice(-3).reverse() as by (by.id)}
					<Disc author={by} size={34} />
				{/each}
			</div>
			<div class="words">
				<p class="title">
					<strong>{who}</strong>
					{callers.length === 1 ? 'is' : 'are'} calling you to {channelName(channel)}
				</p>
				<p class="said small">“{snippet(latest.text, 120)}”</p>
				<div class="acts">
					<button class="btn" data-kind="primary" data-size="small" type="button" onclick={go}>
						{channel === MAIN ? 'Go to the chat' : inRoom ? 'Open the chat' : `Go to ${room.name}`}
					</button>
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => summons.answer(channel)}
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
