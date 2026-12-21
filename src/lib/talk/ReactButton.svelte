<script lang="ts">
	import { picker } from './reacting.svelte.ts';
	import type { ReactionOn } from './reactions.ts';

	/**
	 * The button that opens the emoji picker for a chat line, a thread or a
	 * reply (./ReactionPicker.svelte). Pressed again while the picker is
	 * open from it, it puts the picker away.
	 *
	 * The picker shuts itself on any press outside it, this button included,
	 * before the press arrives here; so whether it was open is noted as the
	 * press starts, and the press does not open it again.
	 */
	let {
		on,
		id,
		what,
		label = false,
		class: extra = ''
	}: {
		on: ReactionOn;
		id: string;
		/** What it is, for a screen reader: "this line", "the reply from Ada". */
		what: string;
		/** Say "React" beside the face, as the forum's row of actions does. */
		label?: boolean;
		class?: string;
	} = $props();

	let button = $state<HTMLButtonElement>();
	let wasOpen = false;
	const open = $derived(picker.openFrom(button));
</script>

<button
	class={['react', extra, { labelled: label }]}
	type="button"
	bind:this={button}
	aria-haspopup="dialog"
	aria-expanded={open}
	title={label ? undefined : 'React'}
	onpointerdown={() => (wasOpen = picker.openFrom(button))}
	onclick={() => {
		const was = wasOpen;
		wasOpen = false;
		if (was || open) {
			picker.close();
			return;
		}
		if (button) picker.open({ on, id, what, anchor: button });
	}}
>
	<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
		<path
			d="M15.2 9.6a6.2 6.2 0 1 1-4.8-6"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
		<path
			d="M7 11.6c.7 1 1.7 1.5 2.8 1.5s2.1-.5 2.8-1.5"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
		<circle cx="7.6" cy="8.2" r="1" fill="currentColor" />
		<circle cx="12" cy="8.2" r="1" fill="currentColor" />
		<path
			d="M15.5 1.8v5M13 4.3h5"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
	</svg>
	{#if label}React{/if}
	<span class="sr-only">{label ? ' to' : 'React to'} {what}</span>
</button>

<style>
	.react {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 28px;
		height: 24px;
		padding: 0;
		font: inherit;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.react:hover,
	.react:focus-visible,
	.react[aria-expanded='true'] {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	/* In a row of actions, with its name, as the forum's Reply is. */
	.labelled {
		width: auto;
		min-height: 32px;
		padding: 0 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		border: 0;
	}

	@media (max-width: 760px) {
		.react:not(.labelled) {
			width: 36px;
			height: 32px;
		}
	}
</style>
