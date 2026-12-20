<script lang="ts">
	/**
	 * A cover: the first of the pictures that loads, and a plain square in the
	 * room's ink with a note on it when none does (or there are none). A
	 * cover marked for adults stays a plain square.
	 */
	let {
		candidates,
		size = 48,
		covered = false
	}: {
		candidates: readonly string[];
		size?: number;
		/** Whether to show the square whatever the pictures are. */
		covered?: boolean;
	} = $props();

	let failed = $state(new Set<string>());
	const src = $derived(covered ? null : (candidates.find((url) => !failed.has(url)) ?? null));

	function gone(url: string) {
		failed = new Set([...failed, url]);
	}
</script>

<span class="art" style:--size="{size}px" aria-hidden="true">
	{#if src}
		{#key src}
			<img
				{src}
				alt=""
				width={size}
				height={size}
				loading="lazy"
				decoding="async"
				referrerpolicy="no-referrer"
				onerror={() => gone(src)}
			/>
		{/key}
	{:else}
		<svg viewBox="0 0 24 24" width={Math.round(size * 0.42)} height={Math.round(size * 0.42)}>
			<path
				d="M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm10-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linejoin="round"
			/>
		</svg>
	{/if}
</span>

<style>
	.art {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--size);
		height: var(--size);
		overflow: hidden;
		color: var(--on-room, var(--text-on-accent));
		background: color-mix(in srgb, var(--room, var(--text-tertiary)) 78%, var(--bg-primary));
		border-radius: min(4px, var(--radius-card));
	}

	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		background: var(--bg-secondary);
	}
</style>
