<script lang="ts">
	/**
	 * A small seal for an account on the group's member list, in the
	 * directory's ink, with what it means on hover and for a screen reader.
	 *
	 * Only a member sees it. The list is the group host's, and the host shows
	 * it to members alone (group.loadMembers), as the Group page does.
	 */
	let { size = 11 }: { size?: number } = $props();
</script>

<span class="joined" title="Joined the group">
	<svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true">
		<circle cx="6" cy="6" r="6" fill="currentColor" />
		<path
			d="m3.3 6.2 1.9 1.9 3.6-3.8"
			fill="none"
			stroke="var(--bg-elevated)"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
	<span class="sr-only">Joined the group</span>
</span>

<style>
	/* In the room's own ink, deepened until something this small reads in it. */
	.joined {
		display: inline-flex;
		flex: none;
		align-items: center;
		color: color-mix(in srgb, var(--room, var(--text-accent)) var(--name-mix), var(--text-primary));
	}

	@media (forced-colors: active) {
		.joined path {
			stroke: Canvas;
		}
	}
</style>
