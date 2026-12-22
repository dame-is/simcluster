<!--
  The longer telling of a setting, folded under a line that names it, so a
  settings page (src/routes/settings) reads short and still says everything
  to whoever wants it: how a thing works, and what it can't do.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { name, children }: { name: string; children: Snippet } = $props();
</script>

<details class="more">
	<summary>
		<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
			<path
				d="M6 3.5 10.5 8 6 12.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		{name}
	</summary>
	<div class="body">{@render children()}</div>
</details>

<style>
	summary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 28px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		list-style: none;
		cursor: pointer;
		border-radius: var(--radius-control);
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:hover {
		color: var(--text-primary);
	}

	svg {
		flex: none;
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.more[open] svg {
		rotate: 90deg;
	}

	.body {
		display: grid;
		gap: 8px;
		padding: 6px 0 2px 18px;
		font-size: 0.92rem;
		color: var(--text-secondary);
	}

	@media (max-width: 760px) {
		summary {
			min-height: 40px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		svg {
			transition: none;
		}
	}
</style>
