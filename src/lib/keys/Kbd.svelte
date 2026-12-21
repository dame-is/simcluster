<script lang="ts">
	import { capsOf, chordsOf, spokenOf, type Binding } from './keys.ts';
	import { keys } from './keys.svelte.ts';

	/**
	 * Keys drawn as caps: ⌘ K, or G H for two pressed one after the other.
	 * Given a shortcut's `id`, it draws the keys that would work for it on
	 * this page, and only where hints are drawn (src/lib/keys/keys.svelte.ts):
	 * nothing on a phone, or with hints turned off. Given `binding`, it draws
	 * those keys whatever the case, for the lists of shortcuts.
	 *
	 * It is hidden from screen readers unless `spoken` is set: beside a
	 * button the keys are in its `aria-keyshortcuts` already.
	 */

	let {
		id,
		binding,
		spoken = false,
		quiet = false
	}: {
		id?: string;
		binding?: Binding | null;
		/** Say the keys to a screen reader too. */
		spoken?: boolean;
		/** Drawn lighter, where the keys are beside something else to read. */
		quiet?: boolean;
	} = $props();

	const shown = $derived(binding ?? keys.hintOf(id));
</script>

{#if shown}
	<span class="keys" data-quiet={quiet || undefined} aria-hidden={spoken ? undefined : 'true'}>
		{#if spoken}<span class="sr-only">{spokenOf(shown, keys.platform)}</span>{/if}
		{#each chordsOf(shown) as chord, i (i)}
			<span class="chord" aria-hidden="true">
				{#each capsOf(chord, keys.platform) as cap, j (j)}<kbd>{cap}</kbd>{/each}
			</span>
		{/each}
	</span>
{/if}

<style>
	.keys {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 5px;
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
	}

	.chord {
		display: inline-flex;
		gap: 2px;
	}

	kbd {
		display: inline-grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		font: inherit;
		color: var(--text-secondary);
		background: var(--bg-elevated);
		border: 1px solid var(--border-medium);
		border-bottom-width: 2px;
		border-radius: var(--radius-control);
	}

	.keys[data-quiet] kbd {
		color: var(--text-tertiary);
		background: transparent;
		border-color: var(--border-subtle);
		border-bottom-width: 1px;
	}
</style>
