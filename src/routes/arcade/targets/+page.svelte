<script lang="ts">
	import { GAMES } from '#lib/arcade/board.ts';
	import GameSide, { bones as sideBones } from '#lib/arcade/GameSide.svelte';
	import { summarise } from '#lib/arcade/reaction.ts';
	import {
		hits,
		MIDDLE,
		nextSpot,
		RADIUS,
		TARGETS,
		verdictFor,
		type Spot
	} from '#lib/arcade/targets.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.targets;

	/** idle: nothing started. running: targets coming. done: all of them hit. */
	type Phase = 'idle' | 'running' | 'done';
	/** Where a press landed, shown for a moment: on a target, or not. */
	type Mark = { id: number; at: Spot; hit: boolean };

	let phase = $state<Phase>('idle');
	let spot = $state<Spot>(MIDDLE);
	/** How long each target took, in milliseconds. */
	let times = $state<number[]>([]);
	let misses = $state(0);
	let marks = $state<Mark[]>([]);
	let lastHit = 0;
	let markId = 0;

	const summary = $derived(phase === 'done' ? summarise(times) : null);

	function mark(at: Spot, hit: boolean) {
		marks.push({ id: ++markId, at, hit });
		if (marks.length > 6) marks.shift();
	}

	function press(event: PointerEvent) {
		if (event.button) return;
		const field = (event.currentTarget as Element).getBoundingClientRect();
		const at = {
			x: (event.clientX - field.left) / field.width,
			y: (event.clientY - field.top) / field.height
		};
		const now = event.timeStamp;

		if (phase !== 'running') {
			if (!hits(MIDDLE, at)) return;
			times = [];
			misses = 0;
			marks = [];
			lastHit = now;
			spot = nextSpot(MIDDLE);
			phase = 'running';
			return;
		}

		if (!hits(spot, at)) {
			misses++;
			mark(at, false);
			return;
		}
		times.push(now - lastHit);
		lastHit = now;
		mark(at, true);
		if (times.length < TARGETS) {
			spot = nextSpot(spot);
			return;
		}
		phase = 'done';
		spot = MIDDLE;
		store.addScore('targets', summarise(times)!.average);
	}
</script>

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="8em"></i></h2>
					<span class="count mono"><i class="bone" style:--bone-w="7em"></i></span>
				</div>
				<div class="arena card" data-waiting></div>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="44%"></i>
				</p>
			</section>
			<aside>
				{@render sideBones()}
			</aside>
		</div>
	{/snippet}

	<div class="game">
		<section>
			<div class="top">
				<h2 class="display">{game.name}</h2>
				<span class="count mono">
					{phase === 'running'
						? `Target ${times.length + 1} of ${TARGETS}`
						: phase === 'done'
							? `${TARGETS} of ${TARGETS}`
							: `${TARGETS} targets`}
				</span>
			</div>

			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="arena card"
				data-phase={phase}
				style:--radius="{RADIUS * 100}%"
				onpointerdown={press}
			>
				{#each marks as m (m.id)}
					<i
						class="mark"
						data-hit={m.hit || undefined}
						style:left="{m.at.x * 100}%"
						style:top="{m.at.y * 100}%"
					></i>
				{/each}

				<i
					class="target"
					data-start={phase !== 'running' || undefined}
					style:left="{spot.x * 100}%"
					style:top="{spot.y * 100}%"
				></i>

				{#if phase === 'idle'}
					<p class="hint">Hit the target in the middle to start, with a mouse or a finger.</p>
				{:else if summary}
					<div class="score" role="status">
						<strong class="display">{game.show(summary.average)}</strong>
						<span>{verdictFor(summary.average)}</span>
						<span class="small">
							Fastest {Math.round(summary.best)} ms, {count(misses, 'miss', 'misses')}.
						</span>
					</div>
					<p class="hint">Hit the target in the middle to go again.</p>
				{/if}
			</div>

			<p class="small muted">
				Your score is the average time a target took, so lower is better. Missing costs nothing but
				the time it takes. The field and the targets grow and shrink together, so a phone and a big
				screen ask the same.
			</p>
		</section>

		<aside>
			<GameSide game="targets" />
		</aside>
	</div>
</RoomShell>

<style>
	.game {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 8);
		gap: var(--cell);
		align-items: start;
	}

	section {
		display: grid;
		gap: 12px;
	}

	.top {
		display: flex;
		align-items: baseline;
		gap: 12px;
		height: var(--cell);
	}

	h2 {
		flex: 1;
		font-size: 1.5rem;
	}

	.count {
		color: var(--text-tertiary);
	}

	.arena {
		position: relative;
		justify-self: center;
		width: min(100%, 64dvh);
		aspect-ratio: 1;
		overflow: hidden;
		cursor: crosshair;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-tap-highlight-color: transparent;
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: 10% 10%;
	}

	/* The arena before the room is open: there to see, not yet to play on. */
	.arena[data-waiting] {
		cursor: default;
	}

	.arena[data-phase='running'] {
		border-color: var(--room);
	}

	.target,
	.mark {
		position: absolute;
		translate: -50% -50%;
		border-radius: 50%;
		pointer-events: none;
	}

	.target {
		width: calc(var(--radius) * 2);
		aspect-ratio: 1;
		background: radial-gradient(
			circle,
			var(--on-room) 0 22%,
			var(--room) 22% 48%,
			var(--on-room) 48% 64%,
			var(--room) 64%
		);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--room) 60%, var(--text-primary));
	}

	.target[data-start] {
		box-shadow:
			0 0 0 2px color-mix(in srgb, var(--room) 60%, var(--text-primary)),
			0 0 0 10px color-mix(in srgb, var(--room) 18%, transparent);
	}

	.mark {
		width: 14px;
		height: 14px;
		border: 2px solid var(--text-tertiary);
		animation: fade-mark 450ms ease-out forwards;
	}

	.mark[data-hit] {
		width: calc(var(--radius) * 2);
		height: auto;
		aspect-ratio: 1;
		border-color: var(--room);
		animation-name: hit-mark;
	}

	@keyframes fade-mark {
		to {
			opacity: 0;
		}
	}

	@keyframes hit-mark {
		to {
			opacity: 0;
			scale: 1.8;
		}
	}

	.hint {
		position: absolute;
		inset: auto 16px 16px;
		text-align: center;
		color: var(--text-tertiary);
		pointer-events: none;
	}

	.score {
		position: absolute;
		top: 14px;
		left: 16px;
		display: grid;
		pointer-events: none;
	}

	.score strong {
		font-size: 2.6rem;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}

	.score span {
		font-weight: 600;
		color: var(--text-secondary);
	}

	.score .small {
		font-weight: 400;
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		.arena {
			width: 100%;
		}
	}
</style>
