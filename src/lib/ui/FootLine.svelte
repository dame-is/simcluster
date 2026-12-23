<script lang="ts">
	import type { Snippet } from 'svelte';
	import { rise } from './motion.ts';

	/**
	 * A line at the foot of the window about the site itself, with what can be
	 * done about it and a way to put it away: part of the site couldn't be
	 * loaded (./Unloaded.svelte), or there is a new version of it
	 * (src/lib/update/NewVersion.svelte).
	 */
	let {
		role,
		action,
		onaction,
		onclose,
		children
	}: {
		/** `alert` for what someone has just asked for and can't have, and `status` for what can wait. */
		role: 'alert' | 'status';
		action: string;
		onaction: () => void;
		onclose: () => void;
		children: Snippet;
	} = $props();
</script>

<div class="line" {role} in:rise>
	<div class="words">{@render children()}</div>
	<div class="row">
		<button class="btn" data-size="small" type="button" onclick={onaction}>{action}</button>
		<button class="btn" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
			Not now
		</button>
	</div>
</div>

<style>
	/* With the dock folded into the mark, it comes down beside the mark, its foot level with the mark's (src/app.css, --dock-drop). */
	.line {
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
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
		transition:
			bottom var(--dock-move),
			left var(--dock-step),
			right var(--dock-step);
	}

	.line[role='alert'] {
		border-color: var(--danger-border);
	}

	/* It gives way to the buttons down to a readable width, and past that they go under it. */
	.words {
		flex: 1 1 220px;
	}

	.row {
		display: flex;
		gap: 4px;
	}

	@media (min-width: 761px) {
		.line {
			bottom: 20px;
		}
	}
</style>
