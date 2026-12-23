<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { disconnected } from './disconnected.svelte.ts';
	import { notifications } from './notifications.svelte.ts';

	/**
	 * Whether the person's Bluesky notifications show on the site, for the
	 * Notifications page under Settings (docs/notifications.md): disconnecting
	 * them, connecting them again, and taking back the permission to read them.
	 *
	 * Disconnecting stops the site at once, with nothing to do at their server.
	 * The permission is part of their sign-in, so only signing in again without
	 * it takes it back, and that is offered once they are disconnected.
	 */

	const server = $derived(account.server ?? 'your server');
	const is = $derived(notifications.bluesky);
	/** Not yet known to be allowed: what this sign-in may do is still being read. */
	const checking = $derived(is === 'loading' && account.notifying === 'unknown');
</script>

<p role="status">
	{#if checking}
		Checking whether they’re connected…
	{:else if is === 'ask' && disconnected.yes}
		Disconnected, and your sign-in doesn’t have the permission to read them.
	{:else if is === 'ask'}
		Your Bluesky notifications can show here too, with those from people in the cluster marked. The
		site only reads them: nothing is marked as read in your Bluesky app.
	{:else if is === 'disconnected'}
		Disconnected. The site doesn’t read your Bluesky notifications, or list them.
	{:else if is === 'error'}
		Connected. {notifications.blueskyError ?? 'Bluesky did not answer just now.'}
	{:else if is === 'loading'}
		Connected. Your Bluesky notifications are being read…
	{:else}
		Connected. Your Bluesky notifications show in the bell and on the Notifications page. The site
		only reads them.
	{/if}
</p>
{#if disconnected.yes && disconnected.unkept}
	<p class="small muted">
		This browser couldn’t keep that, so they’ll show again the next time you open the site. To stop
		them for good, take the permission back.
	</p>
{/if}
{#if disconnected.yes && push.state === 'on' && push.kinds.includes('bluesky')}
	<p class="small muted">
		This device is still sent some from the cluster while the site is closed. That’s chosen under
		<a href="#notifications">On this device</a>.
	</p>
{/if}
<div class="row">
	<!-- One button whatever it says, and only deaf while that is being checked, so the focus stays on it as it is pressed. -->
	<button
		class="btn"
		data-size="small"
		data-kind={is === 'ask' && !disconnected.yes ? 'primary' : undefined}
		type="button"
		disabled={account.busy}
		aria-disabled={checking || undefined}
		onclick={() => {
			if (checking) return;
			if (is === 'ask' || is === 'disconnected') notifications.connectBluesky();
			else notifications.disconnectBluesky();
		}}
	>
		{is === 'ask' ? `Allow at ${server}` : is === 'disconnected' ? 'Connect again' : 'Disconnect'}
	</button>
</div>
{#if is === 'disconnected' && account.notifying === 'yes'}
	<p class="small muted">
		Your sign-in still has the permission to read them. To take that back too, sign in again without
		it at {server}. Whatever else you’ve allowed stays.
	</p>
	<div class="row">
		<button
			class="btn"
			data-size="small"
			type="button"
			disabled={account.busy}
			onclick={() => account.disallowNotifying()}
		>
			Take the permission back
		</button>
	</div>
{/if}
{#if account.error}<p class="small" role="alert">{account.error}</p>{/if}

<style>
	.btn[aria-disabled] {
		cursor: not-allowed;
		opacity: 0.45;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
