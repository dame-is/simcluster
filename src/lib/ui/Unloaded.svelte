<script lang="ts">
	import { rise } from './motion.ts';

	/**
	 * The line at the foot of the window when something was asked for whose
	 * code is fetched only then, and it couldn't be: the connection dropped,
	 * or the site has changed since the page was opened and the old files are
	 * gone. Only loading the page again mends the second, and that is left to
	 * the person, who may have something half written. `onclose`, for "Not
	 * now", is to put away what was asked for, so that asking again fetches
	 * it again.
	 */
	let { onclose }: { onclose: () => void } = $props();
</script>

<div class="note" role="alert" in:rise>
	<p>Part of the site couldn’t be loaded.</p>
	<div class="row">
		<button class="btn" data-size="small" type="button" onclick={() => location.reload()}>
			Load the page again
		</button>
		<button class="btn" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
			Not now
		</button>
	</div>
</div>

<style>
	/* With the dock folded into the mark, it comes down beside the mark, its foot level with the mark's (src/app.css, --dock-drop). */
	.note {
		position: fixed;
		right: calc(var(--page-edge) + var(--dock-aside-right));
		bottom: calc(var(--dock-space) + 8px * (1 - var(--dock-folded)) - var(--dock-drop));
		left: calc(var(--page-edge) + var(--dock-aside-left));
		z-index: 36;
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		justify-content: space-between;
		max-width: 520px;
		padding: 10px 12px 10px 16px;
		margin: 0 auto;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--danger-border);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
		transition:
			bottom var(--dock-move),
			left var(--dock-step),
			right var(--dock-step);
	}

	.row {
		display: flex;
		gap: 4px;
	}

	@media (min-width: 761px) {
		.note {
			bottom: 20px;
		}
	}
</style>
