<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import HowTo from '#lib/install/HowTo.svelte';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import PushSettings from '#lib/push/PushSettings.svelte';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { SITE_NAME } from '#lib/site.ts';

	/**
	 * Notifications, an area of Settings (src/lib/settings/areas.ts): what is
	 * sent to this device while the site is closed (src/lib/push,
	 * docs/push.md), and how to put the site on a phone's home screen, which
	 * an iPhone needs before it can be sent anything. A suggestion over the
	 * page offers the home screen once (src/lib/install); the steps are kept
	 * here for whenever they are wanted after that.
	 *
	 * Each device chooses for itself, so none of this goes to the person's
	 * account. What the rooms say is new while the site is open is another
	 * area (src/routes/settings/rooms).
	 */
</script>

<AreaHead id="notifications" device />

<Setting name="On this device" id="notifications">
	<PushSettings />
</Setting>

{#if homeScreen.seen.device || homeScreen.offered || homeScreen.opened}
	<Setting name="On your home screen" id="home-screen">
		{#if homeScreen.opened}
			<p>
				You’re using {SITE_NAME}
				{homeScreen.seen.device ? 'from your home screen' : 'as an installed app'}.
			</p>
		{:else if homeScreen.seen.device && homeScreen.seen.inApp}
			<p>
				{SITE_NAME} can open from its own icon, like an app. Open this page in your phone’s browser to
				add it: the browser inside another app can’t.
			</p>
		{:else if homeScreen.seen.device}
			<p>{SITE_NAME} can open from its own icon, full screen, without the browser round it.</p>
			{#if homeScreen.offered}
				<div class="row">
					<button class="btn" data-size="small" type="button" onclick={() => homeScreen.install()}>
						Install
					</button>
				</div>
			{:else}
				<HowTo seen={homeScreen.seen} signedIn={account.status === 'in'} />
			{/if}
		{:else}
			<p>This browser can install {SITE_NAME} as an app, in a window of its own.</p>
			<div class="row">
				<button class="btn" data-size="small" type="button" onclick={() => homeScreen.install()}>
					Install
				</button>
			</div>
		{/if}
	</Setting>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
