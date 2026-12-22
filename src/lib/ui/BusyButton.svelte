<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Roll from './Roll.svelte';

	/**
	 * A button for something that takes a moment, such as writing to someone's
	 * own server. While it is under way its words roll over to `doing` and a
	 * line runs along its foot (`.btn[data-doing]` in src/motion.css). When it
	 * has gone well it says `done` for a moment, and then goes back to `label`.
	 *
	 * It takes whatever a button takes. While it is busy or says that it is
	 * done, it keeps its look whatever `disabled` says, so that the line does
	 * not run on a button that has gone faint as the form emptied.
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
		busy: boolean;
		/** Whether what it did went well, read a moment after it stops being busy. */
		ok?: boolean;
	} = $props();

	/** The least time the busy word stays up, so a quick server does not make it a flicker. */
	const LEAST = 480;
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
	/**
	 * It looks as it does when it can be pressed, but a press does nothing. This
	 * and the attribute below read `disabled` first, whatever the phase: they
	 * hear of a change to it only while they read it.
	 */
	const deaf = $derived((!!disabled && phase === 'done') || phase === 'busy');
</script>

<button
	class="btn"
	{...rest}
	disabled={(disabled && phase === 'idle') || undefined}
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
