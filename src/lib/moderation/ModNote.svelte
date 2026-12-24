<script lang="ts">
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { rise } from '#lib/ui/motion.ts';

	/**
	 * The line at the foot of the window after acting for the group: what
	 * was done, with Undo where it can be taken back, or what went wrong.
	 * A room's menu has nowhere to say them once it is put away, and the back
	 * room (src/routes/backroom) says them here too, since its lists can be
	 * long and this shows however far down one the page is.
	 */
</script>

{#if moderation.error}
	<div class="note" data-kind="problem" role="alert" transition:rise>
		<p>{moderation.error}</p>
		<button
			class="btn"
			data-kind="quiet"
			data-size="small"
			type="button"
			onclick={() => moderation.dismiss()}
		>
			OK
		</button>
	</div>
{:else if moderation.done}
	<div class="note" role="status" transition:rise>
		<p>{moderation.done.text}</p>
		{#if moderation.done.undo}
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				disabled={moderation.busy}
				onclick={() => moderation.done?.undo?.()}
			>
				Undo
			</button>
		{/if}
	</div>
{/if}

<style>
	/* With the dock folded into the mark, it comes down beside the mark, its foot level with the mark's (src/app.css, --dock-drop). */
	.note {
		position: fixed;
		right: calc(var(--page-edge) + var(--dock-aside-right));
		bottom: calc(var(--dock-space) + 8px * (1 - var(--dock-folded)) - var(--dock-drop));
		left: calc(var(--page-edge) + var(--dock-aside-left));
		z-index: 30;
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		max-width: 520px;
		padding: 10px 12px 10px 16px;
		margin: 0 auto;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
		transition:
			bottom var(--dock-move),
			left var(--dock-step),
			right var(--dock-step);
	}

	.note[data-kind='problem'] {
		border-color: var(--danger-border);
	}

	@media (min-width: 761px) {
		.note {
			bottom: 20px;
		}
	}
</style>
