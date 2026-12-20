<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Roll from './Roll.svelte';

	/**
	 * A button for something that takes a moment, such as writing to
	 * someone's own server. While it is under way the button says so: its
	 * words roll over to `doing` and a line runs along its foot (the rule for
	 * `.btn[data-doing]` in src/motion.css). When it has gone well the button
	 * says `done` beside a tick for a moment, and then goes back to `label`.
	 *
	 * It takes whatever a button takes. While it is busy, and while it says
	 * that it is done, it keeps its look whatever `disabled` says, so that the
	 * line is not running on a button that has gone faint as the form emptied.
	 * A press does nothing then, unless there is something new to send.
	 */
	let {
		label,
		doing,
		done,
		busy,
		ok = true,
		disabled,
		onclick,
		...rest
	}: Omit<HTMLButtonAttributes, 'children'> & {
		/** What the button says: "Post reply". */
		label: string;
		/** What it says while it works: "Posting". */
		doing: string;
		/** What it says when that went well: "Posted". Left out, it goes straight back to `label`. */
		done?: string;
		/** Whether it is working now. */
		busy: boolean;
		/** Whether what it did went well, read a moment after it stops being busy. */
		ok?: boolean;
	} = $props();

	/** The least time the busy word stays up, so a quick server does not make it a flicker. */
	const LEAST = 480;
	/** How long the done word stays. */
	const SHOWN = 1400;

	let phase = $state<'idle' | 'busy' | 'done'>('idle');
	let since = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		if (busy) {
			clearTimeout(timer);
			since = performance.now();
			phase = 'busy';
			return;
		}
		if (phase !== 'busy') return;
		clearTimeout(timer);
		const settle = () => {
			phase = ok && done ? 'done' : 'idle';
			if (phase === 'done') timer = setTimeout(() => (phase = 'idle'), SHOWN);
		};
		timer = setTimeout(settle, Math.max(0, LEAST - (performance.now() - since)));
	});

	$effect(() => () => clearTimeout(timer));

	const says = $derived(phase === 'busy' ? doing : phase === 'done' && done ? done : label);
	/** It looks as it does when it can be pressed, but a press does nothing. */
	const deaf = $derived(phase === 'busy' || (phase === 'done' && !!disabled));
</script>

<button
	class="btn"
	{...rest}
	disabled={phase === 'idle' ? disabled : undefined}
	data-doing={phase === 'busy' ? '' : undefined}
	aria-busy={phase === 'busy' ? 'true' : undefined}
	aria-disabled={deaf ? 'true' : undefined}
	onclick={(event) => {
		if (deaf) event.preventDefault();
		else onclick?.(event);
	}}
>
	<!-- The words go up to what it is doing and what it did, and come back down to what it says. -->
	<Roll value={says} way={phase === 'idle' ? -1 : 1} />
	{#if phase === 'done'}
		<svg class="tick" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M3.5 8.5 6.5 11.5 12.5 5" pathLength="1" />
		</svg>
	{/if}
</button>

<style>
	.tick {
		flex: none;
		margin: 0 -2px 0 -2px;
	}

	.tick path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
		animation: draw var(--motion-panel) var(--ease-soft) both;
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}
</style>
