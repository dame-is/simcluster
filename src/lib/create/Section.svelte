<!--
  A part of a module on the music board in the Create room that folds: its name on
  a bar, and under it whatever the part holds (a row of keys, a grid, some
  knobs). Pressing the bar opens it or puts it away, and it opens its own
  space as it comes so nothing beside it jumps (`fold` in
  src/lib/ui/motion.ts).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fold } from '#lib/ui/motion.ts';
	import Glyph from './Glyph.svelte';

	let {
		name,
		open = $bindable(true),
		tools,
		children
	}: {
		name: string;
		open?: boolean;
		/** What sits at the far end of the bar while it is open: a switch, a pager. */
		tools?: Snippet;
		children: Snippet;
	} = $props();

	const id = $props.id();
</script>

<section class="part" data-open={open || undefined}>
	<header>
		<button
			class="bar"
			type="button"
			aria-expanded={open}
			aria-controls="{id}-body"
			onclick={() => (open = !open)}
		>
			<span class="turn"><Glyph name="chevron" size={14} /></span>
			<span class="cr-name mono">{name}</span>
		</button>
		{#if open && tools}
			<div class="tools">{@render tools()}</div>
		{/if}
	</header>
	{#if open}
		<div class="body" id="{id}-body" transition:fold>{@render children()}</div>
	{/if}
</section>

<style>
	.part {
		min-width: 0;
		border-top: var(--edge) solid color-mix(in srgb, var(--ink) 22%, var(--border-medium));
	}

	header {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		justify-content: space-between;
		min-height: 40px;
	}

	.bar {
		display: inline-flex;
		flex: 1 1 auto;
		gap: 6px;
		align-items: center;
		min-height: 40px;
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.bar .cr-name {
		color: var(--text-secondary);
	}

	@media (hover: hover) {
		.bar:hover .cr-name {
			color: var(--text-primary);
		}
	}

	.turn {
		display: grid;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.part[data-open] .turn {
		rotate: 90deg;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		min-width: 0;
		padding-block: 4px;
	}

	.body {
		min-width: 0;
		padding-bottom: 12px;
	}

	@media (prefers-reduced-motion: reduce) {
		.turn {
			transition: none;
		}
	}
</style>
