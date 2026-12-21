<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import type { Cover } from './labels.ts';

	/**
	 * What stands in place of pictures with a content warning, until someone
	 * chooses to see them: the warning, a line saying who put it there, and a
	 * Show button, or why there isn't one. The pictures aren't fetched until
	 * Show is pressed. The Feed, Photos and redth.at all use it, and labels.ts
	 * decides when.
	 */
	let {
		cover,
		note = null,
		offer = false,
		lift
	}: {
		cover: Cover;
		/** Who put the warning there, in a line. */
		note?: string | null;
		/** Whether to say that the choices made on Bluesky can hold here, where the site can't read them yet. */
		offer?: boolean;
		/** Called when Show is pressed. */
		lift: () => void;
	} = $props();
</script>

<div class="cover">
	<p class="mono">{cover.says}</p>
	{#if cover.shut === 'signed-out'}
		<p class="small muted">Hidden for people who are signed out, as on Bluesky.</p>
	{:else if cover.shut === 'adult-off'}
		<p class="small muted">Adult content is turned off in your Bluesky settings.</p>
	{:else}
		{#if note}<p class="small muted">{note}</p>{/if}
		<button class="btn" data-size="small" type="button" onclick={lift}>Show</button>
	{/if}
	{#if offer && account.status === 'in' && account.readingLabelPrefs === 'no'}
		<p class="small">
			<a href={resolve('/settings#warnings-title')}>Use my choices from Bluesky</a>
		</p>
	{/if}
</div>

<style>
	.cover {
		display: grid;
		gap: 8px;
		justify-items: start;
		padding: 16px;
		background: var(--surface-subtle);
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 10px,
			var(--border-subtle) 10px 11px
		);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.mono {
		font-weight: 600;
		color: var(--text-secondary);
	}

	p {
		margin: 0;
	}
</style>
