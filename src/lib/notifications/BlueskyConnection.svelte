<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { disconnected } from './disconnected.svelte.ts';
	import { notifications } from './notifications.svelte.ts';

	/**
	 * Whether the person's Bluesky notifications show on the site, for the
	 * Notifications page under Settings (docs/notifications.md): disconnecting
	 * them, and connecting them again.
	 *
	 * Disconnecting stops the site at once, with nothing to do at their server,
	 * and holds wherever they sign in (./disconnected.svelte.ts). The permission
	 * stays, since every sign-in has it, and the card says so.
	 */

	const server = $derived(account.server ?? 'your server');
	const is = $derived(notifications.bluesky);
	/** What this sign-in may do, or what their account says about this, is still being read. */
	const checking = $derived(
		is === 'loading' && (account.notifying === 'unknown' || !disconnected.known)
	);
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
{#if is === 'disconnected'}
	<p class="small muted">
		Signing in always asks to read them. While they’re disconnected, the site doesn’t.
	</p>
{/if}
{#if disconnected.yes && disconnected.unkept && !settings.inAccount}
	<p class="small muted">
		This browser couldn’t keep that, so they’ll show again the next time you open the site.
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
