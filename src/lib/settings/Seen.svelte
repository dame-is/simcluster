<script lang="ts">
	import { settings } from './settings.svelte.ts';

	/**
	 * Whether the other members see where you are, in one word, as a small
	 * pill: a live dot and "Shown", or the dot drawn as a dashed ring and
	 * "Hidden". It goes on a row that unfolds ./PresenceChoice.svelte: your row
	 * at the foot of a list of who is around (./PresenceFold.svelte), and the
	 * Presence row of the account menu (src/lib/ui/AccountMenu.svelte). Drawn
	 * here once, it reads the same in both.
	 *
	 * It is for the eye only: the row it is on says how things stand in words,
	 * for anyone who has the page read to them.
	 */
	const hidden = $derived(settings.hidden);
</script>

<span class="seen mono" data-hidden={hidden || undefined} aria-hidden="true">
	<i class="dot"></i>
	{hidden ? 'Hidden' : 'Shown'}
</span>

<style>
	.seen {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 5px;
		padding: 2px 7px;
		font-size: calc(0.72rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-secondary);
		white-space: nowrap;
		border: var(--edge) solid var(--border-subtle);
		border-radius: 999px;
	}

	/* Shown: a live dot, as on the list of who is around. Hidden: the same dot, drawn as a dashed ring. */
	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.seen[data-hidden] .dot {
		background: none;
		outline: 1.5px dashed var(--text-secondary);
		outline-offset: -1px;
	}
</style>
