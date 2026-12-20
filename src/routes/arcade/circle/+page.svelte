<script lang="ts">
	import { bestFor, GAMES } from '#lib/arcade/board.ts';
	import { scoreCircle, verdictFor, type CircleResult, type Point } from '#lib/arcade/circle.ts';
	import Scoreboard, { bones as boardBones } from '#lib/arcade/Scoreboard.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.circle;

	// The stroke being drawn: its points for scoring, and the same as a path to draw.
	let points: Point[] = [];
	let line = $state('');
	let drawing = $state(false);
	let result = $state<CircleResult | null>(null);

	const best = $derived(bestFor(store.db.scores, 'circle', store.me?.id));

	const why = {
		short: 'That was too short to judge. Draw one whole circle.',
		small: 'Too small to judge. Draw it bigger.',
		line: 'That looks more like a line. Go all the way round.'
	};

	function at(event: PointerEvent): Point {
		const pad = (event.currentTarget as Element).getBoundingClientRect();
		return { x: event.clientX - pad.left, y: event.clientY - pad.top };
	}

	function down(event: PointerEvent) {
		if (event.button) return;
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
		const p = at(event);
		points = [p];
		line = `M${p.x.toFixed(1)},${p.y.toFixed(1)}`;
		result = null;
		drawing = true;
	}

	function move(event: PointerEvent) {
		if (!drawing) return;
		// Every position the pointer passed through, not only the one a frame.
		const pad = (event.currentTarget as Element).getBoundingClientRect();
		let more = '';
		for (const e of event.getCoalescedEvents?.() ?? [event]) {
			const p = { x: e.clientX - pad.left, y: e.clientY - pad.top };
			points.push(p);
			more += `L${p.x.toFixed(1)},${p.y.toFixed(1)}`;
		}
		line += more;
	}

	function up() {
		if (!drawing) return;
		drawing = false;
		result = scoreCircle(points);
		if (!result.ok) return;
		store.addScore('circle', result.score);
	}
</script>

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="8.5em"></i></h2>
				</div>
				<div class="pad card" data-waiting></div>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="46%"></i>
				</p>
			</section>
			<aside>
				<div class="card side">
					<p class="best">
						<span class="small"><i class="bone" style:--bone-w="5em"></i></span>
						<strong class="mono"><i class="bone" style:--bone-w="3.4em"></i></strong>
					</p>
					{@render boardBones(5)}
				</div>
			</aside>
		</div>
	{/snippet}

	<div class="game">
		<section>
			<div class="top">
				<h2 class="display">{game.name}</h2>
			</div>

			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="pad card"
				data-drawing={drawing || undefined}
				onpointerdown={down}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
			>
				<svg aria-hidden="true">
					{#if result?.ok}
						<circle class="ideal" cx={result.circle.cx} cy={result.circle.cy} r={result.circle.r} />
					{/if}
					<path class="stroke" d={line} />
				</svg>

				{#if !line}
					<p class="hint">Draw a circle here, in one go, with a mouse or a finger.</p>
				{:else if result?.ok}
					<div class="score" role="status">
						<strong class="display">{game.show(result.score)}</strong>
						<span>{verdictFor(result.score)}</span>
					</div>
				{:else if result}
					<p class="hint" role="status">{why[result.reason]}</p>
				{/if}
			</div>

			<p class="small muted">
				The dashed line is the true circle closest to yours. You score for staying on it and for
				coming all the way round. Draw again whenever you like.
			</p>
		</section>

		<aside>
			<div class="card side">
				<p class="best">
					<span class="small muted">Your best</span>
					<strong class="mono">{best ? game.show(best.value) : 'none yet'}</strong>
				</p>
				<Scoreboard game="circle" />
			</div>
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
		font-size: 1.5rem;
	}

	.pad {
		position: relative;
		height: min(calc(var(--cell) * 13), 62dvh);
		overflow: hidden;
		cursor: crosshair;
		touch-action: none;
		user-select: none;
		/* Its own finer ruling, to draw against. */
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: calc(var(--cell) / 2) calc(var(--cell) / 2);
	}

	.pad[data-drawing] {
		border-color: var(--room);
	}

	/* The pad before the room is open: there to see, not yet to draw on. */
	.pad[data-waiting] {
		cursor: default;
	}

	.top h2:not(.display) {
		width: 100%;
	}

	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.stroke {
		fill: none;
		stroke: var(--text-primary);
		stroke-width: 4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.ideal {
		fill: color-mix(in srgb, var(--room) 12%, transparent);
		stroke: color-mix(in srgb, var(--room) 70%, var(--text-primary));
		stroke-width: 2;
		stroke-dasharray: 6 6;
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

	.side {
		display: grid;
		gap: 16px;
		padding: 18px;
	}

	.best {
		display: grid;
	}

	.best strong {
		font-size: 1.5rem;
		font-weight: 500;
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		.pad {
			height: min(92vw, 56dvh);
		}
	}
</style>
