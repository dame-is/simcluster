<script lang="ts">
	import { count } from '#lib/data/text.ts';
	import { roomById, type RoomId } from '#lib/rooms.ts';
	import type { Rhythm, Stretch } from './away.ts';

	/**
	 * The time away as a strip, from when the member left to now: a column
	 * for each stretch of it (./away.ts, rhythmOf), as tall as how much was
	 * added in it. With a room beside the floor, its part of each column is
	 * in its ink at the foot and the rest is grey, with a key that says so.
	 * Midnights are marked under it with the day.
	 *
	 * A pointer over a column says when it was and how much. What it shows
	 * is said in words beside it as well (the busiest stretch), and room by
	 * room in the summary, so a screen reader is told the strip is there and
	 * no more.
	 *
	 * While the summary plays the time away back, a line stands at `at` and
	 * what is after it is faint.
	 */
	let {
		rhythm,
		left,
		at = Infinity,
		picked
	}: {
		rhythm: Rhythm;
		/** When the member left, which the strip starts from. */
		left: number;
		at?: number;
		picked: RoomId | 'you';
	} = $props();

	const room = $derived(picked === 'you' ? null : (roomById(picked) ?? null));
	const top = $derived(Math.max(1, ...rhythm.stretches.map((it) => it.total)));
	const span = $derived(rhythm.to - left);
	/** Where a time is along the strip, from 0 at the left to 1 at the right. */
	const along = (t: number) => Math.min(1, Math.max(0, (t - left) / span));

	/** The stretches in view: the first can begin before the member left, and is cut there. */
	const columns = $derived(
		rhythm.stretches.map((it) => {
			const from = along(it.at);
			const to = along(it.at + rhythm.step);
			const mine = room ? (it.rooms[room.id] ?? 0) : 0;
			return { it, from, to, mine };
		})
	);

	/** How wide the strip is drawn, so a day's name keeps clear of the words at its ends. */
	let width = $state(0);

	/** The midnights in it, each with its day, clear of "You left" and "Now". */
	const days = $derived.by(() => {
		const out: { x: number; label: string }[] = [];
		const d = new Date(left);
		d.setHours(24, 0, 0, 0);
		for (; d.getTime() < rhythm.to; d.setDate(d.getDate() + 1)) {
			const x = along(d.getTime());
			if (x * width > 76 && (1 - x) * width > 44)
				out.push({ x, label: d.toLocaleDateString(undefined, { weekday: 'short' }) });
		}
		// A long time away has too many days to name each.
		const every = Math.ceil(out.length / 8);
		return out.filter((_, i) => i % every === 0);
	});

	let hovered = $state<{ col: (typeof columns)[number]; x: number } | null>(null);

	const timeOf = (t: number) =>
		rhythm.step >= 24 * 3_600_000
			? new Date(t).toLocaleDateString(undefined, {
					weekday: 'short',
					day: 'numeric',
					month: 'short'
				})
			: new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric' });

	/** A column in words, for the pointer. */
	function said(it: Stretch, mine: number): string {
		const when = `${timeOf(it.at)} to ${timeOf(it.at + rhythm.step)}`;
		const what = it.total ? count(it.total, 'thing') : 'nothing added';
		return room && mine ? `${when}: ${what}, ${mine} in ${room.name}` : `${when}: ${what}`;
	}

	function point(event: PointerEvent) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const x = (event.clientX - box.left) / box.width;
		const col = columns.find((c) => x >= c.from && x < c.to);
		hovered = col ? { col, x: (col.from + col.to) / 2 } : null;
	}

	const now = $derived(Number.isFinite(at) ? along(at) : null);
</script>

<figure class="rhythm" style:--room={room?.color ?? null} data-room={room ? '' : undefined}>
	<div
		class="plot"
		role="img"
		aria-label="How much was added over the time you were away"
		onpointermove={point}
		onpointerleave={() => (hovered = null)}
	>
		{#each columns as col (col.it.at)}
			{const total = $derived(col.it.total)}
			<div
				class="col"
				style:left="{col.from * 100}%"
				style:width="{(col.to - col.from) * 100}%"
				data-later={(now !== null && col.from >= now) || undefined}
				data-lit={hovered?.col.it.at === col.it.at || undefined}
			>
				{#if total}
					<div class="bar" style:height="{(total / top) * 100}%">
						{#if total - col.mine}<span class="rest" style:flex-grow={total - col.mine}></span>{/if}
						{#if col.mine}<span class="mine" style:flex-grow={col.mine}></span>{/if}
					</div>
				{/if}
			</div>
		{/each}
		{#each days as day (day.x)}
			<span class="midnight" style:left="{day.x * 100}%"></span>
		{/each}
		{#if now !== null}
			<span class="now" style:left="{now * 100}%"></span>
		{/if}
		{#if hovered}
			<span
				class="tip small"
				style:left="{hovered.x * 100}%"
				data-edge={hovered.x < 0.2 ? 'start' : hovered.x > 0.8 ? 'end' : undefined}
			>
				{said(hovered.col.it, hovered.col.mine)}
			</span>
		{/if}
	</div>
	<div class="axis mono" aria-hidden="true" bind:clientWidth={width}>
		<span class="end">You left</span>
		{#each days as day (day.x)}
			<span class="day" style:left="{day.x * 100}%">{day.label}</span>
		{/each}
		<span class="end">Now</span>
	</div>
	{#if room}
		<figcaption class="key small">
			<span><span class="swatch mine"></span>{room.name}</span>
			<span><span class="swatch rest"></span>Everywhere else</span>
		</figcaption>
	{/if}
</figure>

<style>
	.rhythm {
		display: grid;
		gap: 4px;
		margin: 0;
	}

	.plot {
		position: relative;
		height: 64px;
		border-bottom: 1px solid var(--border-medium);
		touch-action: pan-y;
	}

	.col {
		position: absolute;
		top: 0;
		bottom: 0;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	/* Not reached yet, as the time away is played back. */
	.col[data-later] {
		opacity: 0.18;
	}

	/* A column is a bar no wider than 24px and two short of its stretch, so neighbours stand apart. */
	.bar {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: min(24px, calc(100% - 2px));
		min-height: 2px;
	}

	.bar span {
		min-height: 1px;
		flex-basis: 0;
	}

	/* Rounded where it ends, square on the line it stands on. */
	.bar span:first-child {
		border-radius: 3px 3px 0 0;
	}

	.rest {
		background: color-mix(in srgb, var(--text-primary) 45%, var(--bg-elevated));
	}

	.rhythm[data-room] .rest {
		background: var(--data-muted);
	}

	.mine {
		background: var(--room);
	}

	.col[data-lit] .bar {
		filter: brightness(0.9);
	}

	.midnight {
		position: absolute;
		bottom: -5px;
		width: 1px;
		height: 5px;
		background: var(--border-strong);
	}

	.now {
		position: absolute;
		top: -4px;
		bottom: -4px;
		width: 1.5px;
		background: var(--text-primary);
		translate: -50% 0;
	}

	.tip {
		position: absolute;
		bottom: calc(100% + 6px);
		z-index: 2;
		padding: 4px 8px;
		white-space: nowrap;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-pop);
		translate: -50% 0;
		pointer-events: none;
	}

	.tip[data-edge='start'] {
		translate: -10% 0;
	}

	.tip[data-edge='end'] {
		translate: -90% 0;
	}

	.axis {
		position: relative;
		display: flex;
		justify-content: space-between;
		min-height: 1.4em;
		padding-top: 3px;
		font-size: calc(12px * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.day {
		position: absolute;
		top: 3px;
		translate: -50% 0;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		color: var(--text-secondary);
	}

	.key > span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.swatch {
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}

	.swatch.rest {
		background: var(--data-muted);
	}
</style>
