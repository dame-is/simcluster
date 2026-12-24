<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import MessageSettings from '#lib/dm/MessageSettings.svelte';
	import TabSettings from '#lib/notifications/TabSettings.svelte';
	import HowTo from '#lib/install/HowTo.svelte';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import BlueskyConnection from '#lib/notifications/BlueskyConnection.svelte';
	import PushSettings from '#lib/push/PushSettings.svelte';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { SITE_NAME } from '#lib/site.ts';

	/**
	 * Notifications, an area of Settings: what is sent to this device while the
	 * site is closed (src/lib/push, docs/push.md), what a tab left open tells a
	 * computer and whether the person's Bluesky notifications show on the site
	 * (src/lib/notifications), messages on Bluesky (src/lib/dm,
	 * docs/messages.md), and how to put the site on a phone's home screen,
	 * which an iPhone needs before it can be sent anything. Each device chooses
	 * for itself, but for two that hold wherever the person signs in: the
	 * messages, kept by the consumer, and whether their Bluesky notifications
	 * show, kept in their account.
	 */
</script>

<AreaHead id="notifications" />

<Setting name="On this device" id="notifications" device>
	<PushSettings />
</Setting>

<!-- A phone puts a tab to sleep soon after it is out of view, and shows no titles: this is for a computer. -->
{#if !homeScreen.seen.device}
	<Setting name="From an open tab" id="open-tab" device>
		<TabSettings />
	</Setting>
{/if}

<MessageSettings />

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

{#if notifications.bluesky !== 'off'}
	<Setting name="Your Bluesky notifications" id="bluesky">
		<BlueskyConnection />
	</Setting>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
