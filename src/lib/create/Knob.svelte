<!--
  A knob on the music board in the Create room: a disc that turns from seven
  o'clock round to five, with a line on it that points to where it is set and
  an arc behind it filled that far. It is turned by dragging up or to the
  right (Shift for a finer turn), by the arrow keys once it has the focus,
  and put back where it rests by pressing it twice.

  It is a slider to anything that reads the page aloud, named by `label` and
  said as `text` says it. Under it is its name, which gives way to what it
  is set to while it is turned, or a `caption` that always says that. `onstart` is called once before a turn, so the
  board can remember how things were for undo, and `oninput` with each new
  value.
-->
<script lang="ts">
	let {
		value,
		min = 0,
		max = 100,
		step = 1,
		label,
		text = (v: number) => String(v),
		rest,
		size = 44,
		bipolar = false,
		named = true,
		caption,
		onstart,
		oninput
	}: {
		value: number;
		min?: number;
		max?: number;
		step?: number;
		/** What it sets, under it and to anything that reads the page aloud. */
		label: string;
		/** The value in words: "96 bpm", "a little left". */
		text?: (value: number) => string;
		/** Where it goes back to when pressed twice. */
		rest?: number;
		size?: number;
		/** Whether it rests in the middle and turns either way from there, like a pan. */
		bipolar?: boolean;
		/** Whether its name is written under it. */
		named?: boolean;
		/** Written under it in place of its name, for a knob whose setting is worth reading at a glance: "96 bpm". */
		caption?: string;
		onstart?: () => void;
		oninput: (value: number) => void;
	} = $props();

	const share = $derived(Math.min(1, Math.max(0, (value - min) / (max - min))));
	// The arc is three quarters of a circle, written as 75 parts of 100.
	const arc = $derived(
		bipolar
			? { length: Math.abs(share - 0.5) * 75, from: Math.min(share, 0.5) * 75 }
			: { length: share * 75, from: 0 }
	);

	let turning = $state(false);
	let from = { x: 0, y: 0, value: 0 };

	function set(next: number) {
		const held = Math.min(max, Math.max(min, next));
		// To the nearest step, without the crumbs that adding fractions leaves.
		const snapped = Number((Math.round((held - min) / step) * step + min).toFixed(4));
		if (snapped !== value) oninput(snapped);
	}

	function down(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		const knob = event.currentTarget as HTMLElement;
		knob.setPointerCapture(event.pointerId);
		knob.focus();
		turning = true;
		from = { x: event.clientX, y: event.clientY, value };
		onstart?.();
	}

	function move(event: PointerEvent) {
		if (!turning) return;
		const travel = from.y - event.clientY + (event.clientX - from.x);
		set(from.value + (travel / (event.shiftKey ? 600 : 150)) * (max - min));
	}

	function key(event: KeyboardEvent) {
		const big = Math.max(step, (max - min) / 10);
		const by: Record<string, number> = {
			ArrowUp: step,
			ArrowRight: step,
			ArrowDown: -step,
			ArrowLeft: -step,
			PageUp: big,
			PageDown: -big
		};
		let next: number | null = null;
		if (event.key in by) next = value + by[event.key];
		else if (event.key === 'Home') next = min;
		else if (event.key === 'End') next = max;
		if (next === null) return;
		event.preventDefault();
		if (!event.repeat) onstart?.();
		set(next);
	}

	function again() {
		if (rest === undefined || rest === value) return;
		onstart?.();
		oninput(rest);
	}
</script>

<span class="knob" data-turning={turning || undefined} style:--size="{size}px">
	<span
		class="dial"
		role="slider"
		tabindex="0"
		aria-label={label}
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={value}
		aria-valuetext={text(value)}
		title={rest === undefined ? label : `${label}: press twice to put it back`}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={() => (turning = false)}
		onpointercancel={() => (turning = false)}
		onkeydown={key}
		ondblclick={again}
	>
		<svg viewBox="0 0 48 48" aria-hidden="true">
			<circle class="way" cx="24" cy="24" r="21" pathLength="100" />
			<circle
				class="far"
				cx="24"
				cy="24"
				r="21"
				pathLength="100"
				stroke-dasharray="{arc.length} 100"
				stroke-dashoffset={-arc.from}
			/>
		</svg>
		<i class="cap" style:rotate="{-135 + share * 270}deg"></i>
	</span>
	{#if caption}
		<span class="cr-name mono name"><span class="said">{caption}</span></span>
	{:else if named}
		<span class="cr-name mono name">
			<span class="what">{label}</span>
			<span class="now">{text(value)}</span>
		</span>
	{/if}
</span>

<style>
	.knob {
		display: inline-grid;
		gap: 4px;
		justify-items: center;
		min-width: calc(var(--size) + 12px);
	}

	.dial {
		position: relative;
		display: block;
		width: var(--size);
		height: var(--size);
		cursor: ns-resize;
		border-radius: 50%;
		touch-action: none;
		-webkit-tap-highlight-color: transparent;
	}

	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		/* A circle is drawn from three o'clock: this starts it at seven. */
		rotate: 135deg;
	}

	circle {
		fill: none;
		stroke-width: 3;
		stroke-linecap: butt;
	}

	.way {
		stroke: color-mix(in srgb, var(--ink) 18%, var(--well-edge));
		stroke-dasharray: 75 100;
	}

	.far {
		stroke: var(--ink);
		transition:
			stroke-dasharray var(--motion-quick) var(--ease-soft),
			stroke-dashoffset var(--motion-quick) var(--ease-soft);
	}

	.cap {
		position: absolute;
		inset: 15%;
		background: var(--cap);
		border: var(--edge) solid var(--cap-edge);
		border-radius: 50%;
		box-shadow: 0 2px 0 var(--cap-edge);
		transition:
			rotate var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	/* The line that points to where it is set. */
	.cap::after {
		position: absolute;
		top: 8%;
		left: calc(50% - 1.5px);
		width: 3px;
		height: 34%;
		content: '';
		background: var(--text-primary);
		border-radius: 2px;
	}

	@media (hover: hover) {
		.dial:hover .cap {
			background: color-mix(in srgb, var(--ink) 10%, var(--cap));
		}
	}

	/* Under the hand it follows at once, with nothing easing behind it. */
	.knob[data-turning] :is(.cap, .far) {
		transition: none;
	}

	.knob[data-turning] .cap {
		background: color-mix(in srgb, var(--ink) 16%, var(--cap));
	}

	.name {
		display: grid;
		max-width: calc(var(--size) + 28px);
		text-align: center;
		white-space: nowrap;
	}

	/* The name and what it is set to share one place: the setting shows while it is being turned. */
	.name > * {
		grid-area: 1 / 1;
		overflow: hidden;
		text-overflow: ellipsis;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.now {
		color: var(--text-primary);
		opacity: 0;
	}

	.said {
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
	}

	.knob:is([data-turning], :has(.dial:focus-visible)) .what {
		opacity: 0;
	}

	.knob:is([data-turning], :has(.dial:focus-visible)) .now {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.cap,
		.far,
		.name > * {
			transition: none;
		}
	}
</style>
