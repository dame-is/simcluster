<script lang="ts">
	import type { Snippet } from 'svelte';
	import PresenceChoice from './PresenceChoice.svelte';

	/**
	 * Something of yours in a list of who is here (your disc, your row) made
	 * into a button, which opens who sees where you are under it
	 * (./PresenceChoice.svelte). It unrolls downward out of the button, kept
	 * inside the window, and a press outside it or Escape puts it away.
	 */
	let { children, class: kind = '' }: { children: Snippet; class?: string } = $props();

	const id = $props.id();
	let button = $state<HTMLButtonElement>();
	let pop = $state<HTMLElement>();

	/** Under the button, its right edge on the button's, as far as the window lets it. */
	function place(event: ToggleEvent) {
		if (event.newState !== 'open' || !button || !pop) return;
		const at = button.getBoundingClientRect();
		const edge = 8;
		const width = Math.min(300, innerWidth - 2 * edge);
		const left = Math.max(edge, Math.min(at.right - width, innerWidth - width - edge));
		pop.style.setProperty('--x', `${Math.round(left)}px`);
		pop.style.setProperty('--y', `${Math.round(at.bottom + 8)}px`);
		pop.style.setProperty('--w', `${Math.round(width)}px`);
	}
</script>

<button
	class="you {kind}"
	type="button"
	popovertarget="{id}-pop"
	aria-label="Who sees where you are"
	bind:this={button}
>
	{@render children()}
</button>

<div id="{id}-pop" class="pop" popover bind:this={pop} onbeforetoggle={place}>
	<p class="pop-title">Who sees where you are</p>
	<PresenceChoice />
</div>

<style>
	.you {
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: inherit;
		background: none;
		border: 0;
		border-radius: 999px;
		cursor: pointer;
	}

	.pop {
		position: fixed;
		inset: var(--y, 64px) auto auto var(--x, 8px);
		width: var(--w, 300px);
		margin: 0;
		padding: 14px 16px 16px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: presence-shut var(--motion-quick) var(--ease-exit) both;
	}

	.pop:popover-open {
		display: grid;
		gap: 12px;
		animation: presence-open var(--motion-panel) var(--ease-soft);
	}

	.pop-title {
		font-weight: 700;
	}

	@keyframes presence-open {
		from {
			clip-path: inset(-24px -24px 100% -24px);
		}

		to {
			clip-path: inset(-24px);
		}
	}

	@keyframes presence-shut {
		from {
			clip-path: inset(-24px);
		}

		to {
			clip-path: inset(-24px -24px 100% -24px);
		}
	}
</style>
