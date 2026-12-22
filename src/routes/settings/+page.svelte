<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import More from '#lib/settings/More.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';

	/**
	 * The Settings page. The settings themselves are sorted into areas, each
	 * on a page of its own under this one (src/lib/settings/areas.ts), and
	 * the layout round this page lists them (./+layout.svelte): on a phone
	 * that list is most of this page.
	 *
	 * What is left for the page itself is what is true of all of them: where
	 * they are kept. In this browser, and, once someone signs in, in a
	 * private space in their own account, so that every device they sign in
	 * on shares them (src/lib/settings/settings.svelte.ts). A few belong to
	 * the device in front of them and stay in the browser: notifications
	 * (src/lib/push), the minimap (src/lib/floor/corner.svelte.ts), the dock
	 * (src/lib/ui/dockfold.svelte.ts) and the keyboard shortcuts
	 * (src/lib/keys). Each of those wears a tag that says so. A member's
	 * browser also keeps a copy of what it last read in the rooms, which is
	 * said here too, since this is where someone looks for what is kept.
	 */
</script>

<svelte:head>
	<title>Settings · {SITE_NAME}</title>
</svelte:head>

<Setting name="Where they’re kept">
	{#if account.status !== 'in'}
		<p>
			In this browser. Sign in and they’re kept in your own account too, so every device you sign in
			on shares them.
		</p>
		<div class="row">
			<button class="btn" data-size="small" type="button" popovertarget="site-who">Sign in</button>
		</div>
	{:else if settings.sync === 'reading'}
		<p class="muted" role="status">Reading them from your account…</p>
	{:else if settings.inAccount}
		<p>
			In a private space in your own account, and in this browser. A change here reaches your other
			devices the next time you look at them.
		</p>
		<More name="Who can read that space">
			<p>
				Only you, and apps you let in. Your host keeps it as it keeps the rest of your account:
				private, but not encrypted.
			</p>
			<p>
				Choices you haven’t made aren’t written down. The same space keeps how far you’ve read your
				notifications and when you last looked in each room, so your devices agree on what’s new.
			</p>
		</More>
	{:else if settings.sync === 'denied'}
		<p>
			In this browser for now. You signed in before the site could keep settings in your account.
			Sign in again to let it.
		</p>
		<div class="row">
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signInAgain()}
			>
				Sign in again
			</button>
		</div>
	{:else if settings.sync === 'unsupported'}
		<p>
			In this browser. Your host doesn’t keep private spaces yet, so they can’t go in your account.
		</p>
	{:else}
		<p>
			In this browser for now: your account couldn’t be reached. What you change holds here, and
			goes to your account once it can.
		</p>
	{/if}
</Setting>

<Setting name="Only in this browser">
	<p>
		Notifications, the minimap, the dock and keyboard shortcuts depend on the screen and the
		keyboard in front of you, so they stay in this browser whether you’re signed in or not. Each is
		marked <span class="pill">This browser</span>
	</p>
	{#if group.isMember}
		<p class="small muted">
			This browser also keeps a copy of what it last read in the members’ rooms, so they open sooner
			when you come back. Signing out deletes it.
		</p>
	{/if}
</Setting>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.pill {
		margin-left: 2px;
		vertical-align: 0.1em;
	}
</style>
