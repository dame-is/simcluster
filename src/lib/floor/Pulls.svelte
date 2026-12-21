<script lang="ts">
	import { newWords, shownCount } from '#lib/news/news.ts';
	import type { Room, RoomId } from '#lib/rooms.ts';
	import { rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { boxOf, type Insets, type Transform } from './geometry.ts';
	import { pullsFor, tagOf, type Target } from './pull.ts';

	/**
	 * Pulls towards the rooms on Home that have something new in them, where
	 * the tag on the room's tile is out of view: a chip at the edge of the
	 * window on the line to it, with the room's name, an arrow at it and how
	 * many new things it holds, and a glow on that edge in the room's ink. Every few seconds the chip
	 * leans towards the room and the glow brightens with it, a nudge the way
	 * to go; where there are several they take turns. Pressing one brings the
	 * room into view (Floor.svelte). Where less motion is asked for they hold
	 * still.
	 *
	 * Where the chips go is worked out in pull.ts.
	 */
	let {
		rooms,
		t,
		width,
		height,
		insets,
		onpull
	}: {
		rooms: { room: Room; count: number }[];
		t: Transform;
		width: number;
		height: number;
		insets: Insets;
		onpull: (id: RoomId) => void;
	} = $props();

	/** How big a chip is drawn: its height, and its width from its words, near enough to keep chips apart. */
	const CHIP_H = 30;
	const chipW = (name: string, count: number) =>
		46 + name.length * 7.6 + String(shownCount(count)).length * 6.5;

	const nameOf = (room: Room) => room.short ?? room.name;

	const targets = $derived<Target[]>(
		rooms.map(({ room, count }) => ({
			id: room.id,
			box: tagOf(boxOf(room.cells)),
			w: chipW(nameOf(room), count),
			h: CHIP_H
		}))
	);
	const pulls = $derived(pullsFor(targets, t, width, height, insets));
	const byId = $derived(new Map(rooms.map((entry) => [entry.room.id as string, entry])));
</script>

{#if pulls.length}
	<div class="pulls" role="group" aria-label="Rooms out of view with something new">
		{#each pulls as pull, i (pull.id)}
			{const entry = $derived(byId.get(pull.id)!)}
			<div
				class="pull"
				style:--room={entry.room.color}
				style:--on-room={entry.room.on}
				style:--dx="{pull.dx * 5}px"
				style:--dy="{pull.dy * 5}px"
				style:--turn="{-i * 0.9}s"
				in:rise={{ y: 0 }}
				out:rise={{ y: 0 }}
			>
				<i class="glow" aria-hidden="true" style:translate="{pull.ex}px {pull.ey}px"></i>
				<button
					class="chip"
					type="button"
					style:translate="calc({pull.x}px - 50%) calc({pull.y}px - 50%)"
					aria-label="{entry.room.name}: {newWords(entry.count)}. Bring it into view."
					onclick={() => onpull(entry.room.id)}
				>
					<svg
						class="arrow"
						viewBox="0 0 16 16"
						width="14"
						height="14"
						aria-hidden="true"
						style:rotate="{Math.atan2(pull.dy, pull.dx)}rad"
					>
						<path
							d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
						/>
					</svg>
					<span class="name">{nameOf(entry.room)}</span>
					<span class="count mono" aria-hidden="true">
						<Roll value={shownCount(entry.count)} />
					</span>
				</button>
			</div>
		{/each}
	</div>
{/if}

<style>
	/* Over the floor and under its tools and the card: only the chips take a press. */
	.pulls,
	.pull {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	/*
	 * One nudge every few seconds: a lean towards the room, quick out and
	 * slow back, then stillness. Each pull's turn comes round in order.
	 */
	.pull {
		--every: 3.6s;
	}

	.glow {
		position: absolute;
		top: 0;
		left: 0;
		width: 200px;
		height: 200px;
		margin: -100px 0 0 -100px;
		background: radial-gradient(
			closest-side,
			color-mix(in srgb, var(--room) 26%, transparent),
			transparent
		);
		border-radius: 50%;
		opacity: 0.5;
		animation: glow var(--every) var(--ease-soft) var(--turn) infinite;
	}

	.chip {
		position: absolute;
		top: 0;
		left: 0;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		padding: 0 5px 0 8px;
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: 1.5px solid color-mix(in srgb, var(--room) 70%, var(--border-medium));
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-tool);
		cursor: pointer;
		pointer-events: auto;
		animation: tug var(--every) var(--ease-soft) var(--turn) infinite;
		transition: background var(--motion-quick) var(--ease-soft);
	}

	.chip:hover {
		background: color-mix(in srgb, var(--room) 12%, var(--bg-elevated));
	}

	.arrow {
		flex: none;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.count {
		display: inline-grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		font-size: calc(13px * var(--mono-scale));
		color: var(--on-room);
		background: var(--room);
		border-radius: 2px;
	}

	@keyframes tug {
		0%,
		45%,
		100% {
			transform: none;
		}

		12% {
			transform: translate(var(--dx), var(--dy));
		}
	}

	@keyframes glow {
		0%,
		45%,
		100% {
			opacity: 0.5;
		}

		12% {
			opacity: 1;
		}
	}

	/* The rule at the end of src/app.css stops the nudge; the glow stays as it rests. */
</style>
