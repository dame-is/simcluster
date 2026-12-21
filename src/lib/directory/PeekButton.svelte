<script lang="ts">
	import type { Snippet } from 'svelte';
	import { opens, peek } from './peek.svelte.ts';

	/**
	 * Someone's name, or their disc and name together, as a button that opens
	 * their card beside it (./Peek.svelte). It looks like what it holds; a
	 * line under the name, where something can point, says it can be pressed.
	 * Not for inside a link: there the press belongs to the link.
	 */
	let {
		did,
		name,
		class: extra = '',
		children
	}: { did: string; name: string; class?: string; children: Snippet } = $props();

	let button = $state<HTMLButtonElement>();
	const open = $derived(peek.openFrom(button));
</script>

<button
	class={['peek', extra]}
	type="button"
	bind:this={button}
	aria-haspopup="dialog"
	aria-expanded={open}
	{@attach opens(did, name)}
>
	{@render children()}
</button>

<style>
	.peek {
		min-width: 0;
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: inherit;
		background: none;
		border: 0;
		border-radius: 3px;
		cursor: pointer;
	}

	@media (hover: hover) {
		.peek:hover :global(:is(strong, .name)) {
			text-decoration: underline 1px;
			text-underline-offset: 3px;
		}
	}

	.peek[aria-expanded='true'] :global(:is(strong, .name)) {
		text-decoration: underline 1px;
		text-underline-offset: 3px;
	}

	.peek:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}
</style>
