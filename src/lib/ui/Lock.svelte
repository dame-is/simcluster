<script lang="ts">
	/** A small padlock, for what only members can open. */
	let { size = 14 }: { size?: number } = $props();
</script>

<svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" class="lock">
	<rect x="3" y="7" width="10" height="7.5" rx="1.2" fill="currentColor" />
	<path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.6" />
</svg>

<style>
	.lock {
		flex: none;
	}
</style>
