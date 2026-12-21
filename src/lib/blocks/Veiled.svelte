<script lang="ts">
	import type { Veil } from '#lib/data/types.ts';
	import { sayVeiled, type Stubbed } from './hidden.ts';
	import { hidden } from './hidden.svelte.ts';

	/**
	 * A stub where someone hidden from the member wrote (./hidden.ts): what
	 * it stands for and why, with no name. A block's reads the same whoever
	 * blocked whom, and can't be opened. A mute's has Show, which shows
	 * `ids` for the rest of the visit.
	 */
	let {
		veil,
		what,
		ids,
		people = 1
	}: {
		veil: Veil;
		what: Stubbed;
		/** The posts it stands for. */
		ids: readonly string[];
		/** How many people wrote them; said only for a mute. */
		people?: number;
	} = $props();
</script>

<span class="veiled small" data-veil={veil}>
	<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		{#if veil === 'block'}
			<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.4" />
			<path d="m4.1 11.9 7.8-7.8" stroke="currentColor" stroke-width="1.4" />
		{:else}
			<path
				d="M2.5 8s2-3.8 5.5-3.8S13.5 8 13.5 8s-2 3.8-5.5 3.8S2.5 8 2.5 8Z"
				fill="none"
				stroke="currentColor"
				stroke-width="1.3"
			/>
			<path d="m3.5 12.5 9-9" stroke="currentColor" stroke-width="1.4" />
		{/if}
	</svg>
	<span>{sayVeiled(veil, what, ids.length, people)}</span>
	{#if veil === 'mute'}
		<button class="show" type="button" onclick={() => hidden.show(ids)}>
			Show<span class="sr-only">{ids.length === 1 ? ' it' : ' them'}</span>
		</button>
	{/if}
</span>

<style>
	.veiled {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		color: var(--text-tertiary);
	}

	svg {
		flex: none;
	}

	.show {
		padding: 2px 8px;
		font: inherit;
		font-weight: 600;
		color: var(--text-secondary);
		background: none;
		border: 1px solid var(--border-medium);
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.show:hover {
			color: var(--text-primary);
			border-color: var(--border-strong);
		}
	}
</style>
