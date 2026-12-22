<script lang="ts">
	import { resolve } from '$app/paths';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import { guide } from './guide.svelte.ts';
	import type { Offered, Task } from './steps.ts';
	import { tour } from './tour.svelte.ts';
	import TourBar from './TourBar.svelte';

	/**
	 * The tour, open: how far round the rooms the person has got, as a bar
	 * and in words, what it suggests next, the things to try with a tick by
	 * each one done, and every room with a tick by each one gone into.
	 *
	 * What it suggests is the next room in the tour's order, or, in a room
	 * with something on the list still to do there, that. Everything in it
	 * goes where it says, and `onjump` is told, so whatever holds the card
	 * can put itself away. Opened in the moment after the last of it was
	 * done, it says that the tour goes once it is closed (./TourNote.svelte).
	 *
	 * Under the things to try is what is optional on this device: putting the
	 * site on the home screen, on a phone or tablet, and turning on
	 * notifications (`extrasOf` in ./steps.ts). Both go to Notifications under
	 * Settings, except where the browser has offered to install the site: then
	 * pressing the line makes the offer. They are never what comes next.
	 *
	 * In a wide window it is what the tour's button among the site's tools
	 * opens. On a phone it heads the list of places, which already ticks off
	 * the rooms, so there it leaves its own list of them out (`rooms`).
	 */
	let {
		rooms = true,
		onjump
	}: {
		/** Whether to list the rooms. */
		rooms?: boolean;
		onjump?: () => void;
	} = $props();

	const uid = $props.id();
	const p = $derived(guide.progress);
	const extras = $derived(guide.extras);
	const next = $derived(guide.next);
	/** Just starting: a line on what this is. */
	const fresh = $derived(p.seen + p.done < 4);

	/** Where a thing is done. */
	const hrefOf = (task: Task) => resolve(task.path);

	/** A thing's ink: its room's, or the site's own for one done anywhere. */
	const inkOf = (task: Task) => (task.room ? roomById(task.room)?.color : 'var(--text-accent)');

	/** Something optional pressed: to its page, or, where the browser has offered to install the site, to its offer. */
	function pressed(event: MouseEvent, { extra, done }: Offered) {
		if (extra.id === 'home-screen' && !done && homeScreen.offered) {
			event.preventDefault();
			void homeScreen.install();
		} else onjump?.();
	}
</script>

{#snippet tick()}
	<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
		<path
			d="M3.5 8.5 6.5 11.5 12.5 4.5"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<section class="tour" aria-labelledby="{uid}-title">
	<div class="head">
		<h2 id="{uid}-title" class="title">Tour</h2>
		<span class="count mono">{p.seen} of {p.rooms.length} rooms</span>
	</div>

	<TourBar rooms={p.rooms} leaving={tour.leaving} />

	{#if fresh}
		<p class="small muted">
			Go into each room and try a few things there. They’re ticked off as you go, on every device
			you sign in on.
		</p>
	{/if}

	{#if next}
		{const href = $derived(next.kind === 'room' ? resolve(next.room.path) : hrefOf(next.task))}
		{const ink = $derived(next.kind === 'room' ? next.room.color : inkOf(next.task))}
		<a class="next" {href} style:--room={ink} onclick={() => onjump?.()}>
			<span class="next-kicker mono">
				{next.kind === 'here' ? 'Try it here' : next.kind === 'room' ? 'Next room' : 'Still to try'}
			</span>
			<span class="next-name">{next.kind === 'room' ? next.room.name : next.task.name}</span>
			<span class="next-how small">{next.kind === 'room' ? next.room.blurb : next.task.how}</span>
			<svg class="next-go" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path
					d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
				/>
			</svg>
		</a>
	{:else}
		<p class="done">
			You’ve been into every room and tried everything on the list.
			{tour.leaving ? 'The tour goes away when you close this.' : 'The tour can go now.'}
			{#if extras.some((one) => !one.done)}
				What’s optional stays in Settings, under Notifications.
			{/if}
		</p>
	{/if}

	<div class="part">
		<h3 id="{uid}-tasks">
			Things to try <span class="mono part-count">{p.done} of {p.tasks.length}</span>
		</h3>
		<ul class="tasks" aria-labelledby="{uid}-tasks">
			{#each p.tasks as { task, done } (task.id)}
				<li>
					<a
						class="task"
						href={hrefOf(task)}
						data-done={done || undefined}
						style:--room={inkOf(task)}
						onclick={() => onjump?.()}
					>
						<span class="check">
							{#if done}{@render tick()}{/if}
						</span>
						<span class="task-name">{task.name}</span>
						{#if done}<span class="sr-only">(done)</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	</div>

	{#if extras.length}
		<div class="part">
			<h3 id="{uid}-extras">
				On this device <span class="mono part-count">optional</span>
			</h3>
			<ul class="tasks" aria-labelledby="{uid}-extras">
				{#each extras as one (one.extra.id)}
					<li>
						<a
							class="task extra"
							href={resolve(one.extra.path)}
							data-done={one.done || undefined}
							onclick={(event) => pressed(event, one)}
						>
							<span class="check">
								{#if one.done}{@render tick()}{/if}
							</span>
							<span class="extra-text">
								<span class="task-name">{one.extra.name}</span>
								{#if one.done}
									<span class="sr-only">(done)</span>
								{:else}
									<span class="extra-how small">{one.how}</span>
								{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if rooms}
		<div class="part">
			<h3 id="{uid}-rooms">Rooms</h3>
			<ul class="rooms" aria-labelledby="{uid}-rooms">
				{#each p.rooms as { room, seen } (room.id)}
					<li>
						<a
							class="room"
							href={resolve(room.path)}
							data-seen={seen || undefined}
							style:--room={room.color}
							style:--on-room={room.on}
							onclick={() => onjump?.()}
						>
							<span class="swatch">
								{#if seen}{@render tick()}{/if}
							</span>
							{room.short ?? room.name}
							{#if seen}<span class="sr-only">(been)</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	<div class="foot">
		<button
			class="btn"
			data-kind="quiet"
			data-size="small"
			type="button"
			onclick={() => {
				tour.putAway();
				onjump?.();
			}}
		>
			Put the tour away
		</button>
		<span class="small muted">Settings can bring it back.</span>
	</div>
</section>

<style>
	.tour {
		display: grid;
		gap: 12px;
	}

	.head {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}

	.title {
		flex: 1;
		font-size: 1.06rem;
		font-weight: 700;
	}

	.count,
	.part-count {
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* What it suggests next: a way in, edged and tinted in the ink of where it goes. */
	.next {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: 10px;
		padding: 10px 12px;
		color: var(--text-primary);
		text-decoration: none;
		background: color-mix(in srgb, var(--room) 10%, var(--bg-elevated));
		border: var(--edge) solid color-mix(in srgb, var(--room) 50%, var(--border-medium));
		border-left: 4px solid var(--room);
		border-radius: var(--radius-control);
		transition: background var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.next:hover {
			background: color-mix(in srgb, var(--room) 18%, var(--bg-elevated));
		}
	}

	.next-kicker {
		grid-column: 1;
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-secondary);
	}

	.next-name {
		grid-column: 1;
		font-weight: 700;
	}

	.next-how {
		grid-column: 1;
		color: var(--text-secondary);
	}

	.next-go {
		grid-column: 2;
		grid-row: 1 / span 3;
		align-self: center;
	}

	.done {
		font-weight: 600;
	}

	.part {
		display: grid;
		gap: 6px;
	}

	.part h3 {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.tasks {
		display: grid;
		gap: 1px;
	}

	.task {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 32px;
		margin: 0 -6px;
		padding: 0 6px;
		font-size: 0.92rem;
		font-weight: 550;
		color: var(--text-primary);
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.task:hover {
			background: var(--bg-secondary);
		}
	}

	.task[data-done] .task-name {
		color: var(--text-secondary);
	}

	/* A box to tick, ringed in the ink of the room the thing is done in, and filled with it once done. */
	.check {
		display: grid;
		flex: none;
		place-items: center;
		width: 18px;
		height: 18px;
		color: var(--bg-elevated);
		border: 1.5px solid color-mix(in srgb, var(--room) 60%, var(--border-medium));
		border-radius: 50%;
		transition:
			background var(--motion-panel) var(--ease-soft),
			border-color var(--motion-panel) var(--ease-soft);
	}

	.task[data-done] .check {
		background: var(--room);
		border-color: var(--room);
	}

	/* Something optional: the site's own ink, and a line on it until it is done. */
	.extra {
		--room: var(--text-accent);
		align-items: flex-start;
		padding: 5px 6px;
	}

	.extra .check {
		margin-top: 0.1em;
	}

	.extra-text {
		display: grid;
		min-width: 0;
	}

	.extra-how {
		font-weight: 400;
		color: var(--text-secondary);
	}

	/* The rooms as chips, each with its ink: an outline until it has been gone into, then filled and ticked. */
	.rooms {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.room {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 28px;
		padding: 0 8px 0 6px;
		font-size: 0.84rem;
		font-weight: 600;
		color: var(--text-secondary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.room[data-seen] {
		color: var(--text-primary);
		border-color: color-mix(in srgb, var(--room) 55%, var(--border-medium));
	}

	@media (hover: hover) {
		.room:hover {
			background: color-mix(in srgb, var(--room) 12%, var(--bg-elevated));
		}
	}

	.swatch {
		display: grid;
		flex: none;
		place-items: center;
		width: 14px;
		height: 14px;
		color: var(--on-room);
		border: 1.5px solid var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.room[data-seen] .swatch {
		background: var(--room);
	}

	.swatch :global(svg) {
		width: 10px;
		height: 10px;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		padding-top: 10px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.foot .btn {
		margin-left: -8px;
	}
</style>
