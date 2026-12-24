<script lang="ts">
	import { tabNotices } from './tell.svelte.ts';

	/**
	 * Notices from an open tab (./tell.svelte.ts), for the Notifications page
	 * under Settings: on or off in this browser.
	 */
</script>

{#if tabNotices.permission === null}
	<p>The number in the tab’s title is what’s new in your bell.</p>
{:else}
	<p>
		The number in the tab’s title is what’s new in your bell. Your computer can pop up each one too,
		while the site is open but out of view.
	</p>
	{#if tabNotices.permission === 'denied'}
		<p class="small muted">Blocked in this browser’s settings for now.</p>
	{:else if tabNotices.on}
		{#if tabNotices.shown}
			<p class="small muted" role="status">
				You should have just seen one. If not, check your computer lets this browser show them.
			</p>
		{/if}
		<div>
			<button class="btn" data-size="small" type="button" onclick={() => tabNotices.turnOff()}>
				Turn off
			</button>
		</div>
	{:else}
		<div>
			<button
				class="btn"
				data-kind="primary"
				data-size="small"
				type="button"
				onclick={() => tabNotices.turnOn()}
			>
				Turn on
			</button>
		</div>
	{/if}
{/if}
