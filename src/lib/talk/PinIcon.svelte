<script lang="ts">
	/** A pushpin, drawn in the colour of the words beside it: for what the group has pinned. */
	let { size = 14, class: extra = '' }: { size?: number; class?: string } = $props();
</script>

<svg class={extra} viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
	<path
		d="M5.5 2.5h5M6.5 2.5v4L4.5 9h7l-2-2.5v-4M8 9v4.5"
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
</svg>
