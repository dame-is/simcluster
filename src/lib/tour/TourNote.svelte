<script lang="ts">
	import { untrack } from 'svelte';
	import { roomById } from '#lib/rooms.ts';
	import { PANEL, rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { guide } from './guide.svelte.ts';
	import TourBar from './TourBar.svelte';
	import { extraById, goesNow, taskById } from './steps.ts';
	import { tour, type Ticked } from './tour.svelte.ts';

	/**
	 * A moment's notice that something on the tour has been ticked off in
	 * front of the person: the room they have just gone into, with the bar of
	 * rooms and how many that makes, or the thing they have just done. In a
	 * wide window it hangs from the tour's button among the site's tools,
	 * whose bar has just filled a piece, and on a phone, where there is no
	 * such button, it stands at the top of the screen with a bar of its own. Pressing
	 * it opens the tour. It goes by itself after a few seconds, stays while
	 * it is pointed at or has the focus, and goes at once when the tour is
	 * opened, which says it all already.
	 *
	 * It also sees the tour off. When the last thing on it has been ticked
	 * off, the tour is put away, and the notice says that it is all done. The
	 * button stays until the notice has gone, and the card too if it was
	 * opened from it, and then folds away. One that was already all done when
	 * the page opened goes without a notice, unless it was brought back from
	 * Settings.
	 *
	 * What the rooms or the account already held when the page opened is not
	 * news, and is ticked off without a word (./tour.svelte.ts).
	 *
	 * Something optional done on this device has its notice too, without a
	 * count, since it doesn't count towards the tour, and not while the tour
	 * is open.
	 */

	/** How long it stays, in milliseconds. */
	const STAYS = 4500;
	/** How long it stays when it says the whole tour is done. */
	const LAST_STAYS = 7000;

	let shown = $state.raw<Ticked | null>(null);
	let held = $state(false);
	/** Where the tour's button stands in a wide window, to hang from: null to stand at the window's edge. */
	let left = $state<number | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** The last one it gave notice of: once is enough, though what it waits on (a save, say) changes again. */
	let told: Ticked | null = null;

	/** Whose tour has been seen in this tab with something still to do: an account's DID. */
	let shortFor: string | null = null;

	// All done: it puts itself away. Before the notice below, which shows only while the tour does.
	$effect(() => {
		if (!guide.known) return;
		const { record, whose } = tour;
		const { finished } = guide.progress;
		untrack(() => {
			if (!finished) {
				shortFor = whose;
				return;
			}
			const wasShort = shortFor === whose;
			shortFor = null;
			if (!goesNow(record, finished, wasShort)) return;
			if (wasShort) tour.finish();
			else tour.putAway();
		});
	});

	$effect(() => {
		const ticked = tour.ticked;
		const on = guide.on;
		untrack(() => {
			if (!on || !ticked || ticked === told || Date.now() - ticked.at > STAYS) {
				if (!on) shown = null;
				return;
			}
			// The card, while it is open, shows what was done on this device being ticked off itself.
			if (ticked.kind === 'extra' && tour.open) {
				told = ticked;
				return;
			}
			const button = display.phone ? null : document.querySelector('.tour-btn');
			left = button ? Math.round(button.getBoundingClientRect().left) : null;
			shown = told = ticked;
			wait();
		});
	});

	// The tour opened says what has been ticked off itself.
	$effect(() => {
		if (tour.open) untrack(() => (shown = null));
	});

	function wait() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			if (!held) shown = null;
		}, stays());
	}

	const stays = () => (last ? LAST_STAYS : STAYS);

	// The tour goes once the notice has, and the card if it is open: a moment
	// after, so that a card still closing is not emptied as it goes.
	$effect(() => {
		if (!tour.leaving || shown || tour.asked || tour.open) return;
		const going = setTimeout(() => tour.left(), PANEL);
		return () => clearTimeout(going);
	});

	$effect(() => () => clearTimeout(timer));

	const room = $derived(shown?.kind === 'room' ? roomById(shown.id) : undefined);
	const task = $derived(shown?.kind === 'task' ? taskById(shown.id) : undefined);
	const extra = $derived(shown?.kind === 'extra' ? extraById(shown.id) : undefined);
	const p = $derived(guide.progress);
	/** The last of the tour has just been ticked off. */
	const last = $derived(!!shown && !extra && p.finished);
	const said = $derived(
		last
			? `That’s the whole tour: ${p.rooms.length} rooms and ${p.tasks.length} things tried.`
			: room
				? `${room.name} ticked off: ${p.seen} of ${p.rooms.length} rooms.`
				: task
					? `${task.did}. ${p.done} of ${p.tasks.length} things tried.`
					: extra
						? `${extra.did}, on this device.`
						: ''
	);
</script>

<div class="sr-only" role="status">{said}</div>

{#if shown && (room || task || extra)}
	<button
		class="note"
		type="button"
		style:--room={room?.color ?? (task?.room ? roomById(task.room)?.color : undefined)}
		style:left={left === null ? undefined : `${left}px`}
		aria-label="{said} Open the tour."
		onclick={() => {
			shown = null;
			tour.ask();
		}}
		onpointerenter={() => (held = true)}
		onpointerleave={() => {
			held = false;
			wait();
		}}
		onfocus={() => (held = true)}
		onblur={() => {
			held = false;
			wait();
		}}
		in:rise={{ y: -6 }}
		out:rise
	>
		<span class="check" aria-hidden="true">
			<svg viewBox="0 0 16 16" width="12" height="12">
				<path
					d="M3.5 8.5 6.5 11.5 12.5 4.5"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		</span>
		<span class="what" aria-hidden="true">
			{#if last}
				<span class="name">That’s the whole tour</span>
				<span class="mono small count">
					{p.rooms.length} rooms, {p.tasks.length} things
				</span>
			{:else if room}
				<span class="name">{room.name}</span>
				<span class="mono small count"><Roll value={p.seen} /> of {p.rooms.length} rooms</span>
			{:else if task}
				<span class="name">{task.did}</span>
				<span class="mono small count"><Roll value={p.done} /> of {p.tasks.length} things</span>
			{:else if extra}
				<span class="name">{extra.did}</span>
				<span class="mono small count">On this device</span>
			{/if}
		</span>
		{#if (room || last) && display.phone}
			<span class="bar"><TourBar rooms={p.rooms} size="small" leaving={last} /></span>
		{/if}
	</button>
{/if}

<style>
	/*
	 * Under the tour's button in a wide window (`left` says where that is).
	 * Above the page and its corner cards, and under anything the tools open.
	 */
	.note {
		position: fixed;
		top: calc(var(--bar-h) + 2px);
		left: var(--tool-edge);
		z-index: 21;
		display: flex;
		align-items: center;
		gap: 10px;
		max-width: calc(100vw - 2 * var(--tool-edge));
		padding: 8px 12px 8px 9px;
		text-align: left;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid
			color-mix(in srgb, var(--room, var(--text-accent)) 55%, var(--border-strong));
		border-left: 4px solid var(--room, var(--text-accent));
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		cursor: pointer;
	}

	/*
	 * On a phone, at the top of the screen: over the dock it would cover what
	 * a room has at its foot, such as the box to write in the chat, just as
	 * the tour asks for something to be written there.
	 */
	@media (max-width: 760px) {
		.note {
			top: calc(var(--inset-top) + var(--dock-gap));
			right: var(--dock-gap);
			left: var(--dock-gap);
			max-width: none;
		}
	}

	.check {
		display: grid;
		flex: none;
		place-items: center;
		width: 20px;
		height: 20px;
		color: var(--bg-elevated);
		background: var(--room, var(--text-accent));
		border-radius: 50%;
		animation: tick var(--motion-panel) var(--ease-soft) 120ms backwards;
	}

	@keyframes tick {
		from {
			scale: 0.4;
			opacity: 0;
		}
	}

	.what {
		display: grid;
		min-width: 0;
	}

	.name {
		overflow: hidden;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.count {
		color: var(--text-secondary);
	}

	.bar {
		display: flex;
		flex: none;
		margin-left: 4px;
	}
</style>
