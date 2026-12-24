<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import { personal } from './config.ts';
	import KindPicker from './KindPicker.svelte';
	import { push } from './push.svelte.ts';

	/**
	 * Notifications on this device, for the Notifications page under Settings
	 * (docs/push.md): turning them on and off, which kinds, and whose they are.
	 * Each browser holds its own subscription, so each device is its own.
	 */

	const tiedElsewhere = $derived(!!push.standing?.did && push.standing.did !== account.did);
	const member = $derived(access().kind === 'member');
	const moderator = $derived(moderation.powers.read);
</script>

{#if push.state === 'unknown'}
	<p class="muted">Looking at this device…</p>
{:else if push.reach === 'unset'}
	<p class="muted">Notifications aren’t set up on this version of the site yet.</p>
{:else if push.reach === 'install'}
	<p>
		An iPhone or iPad takes notifications from a website only once it’s on your Home Screen. Add {SITE_NAME}
		with the steps under <a href="#home-screen">On your home screen</a>, open it from there, and
		turn them on here.
	</p>
	<p class="small muted">
		Needs iOS or iPadOS 16.4 or later. Each copy on a Home Screen is its own, so turn them on in the
		one you use.
	</p>
{:else if push.reach === 'unsupported'}
	<p>This browser can’t be sent notifications by websites.</p>
{:else if push.state === 'blocked'}
	<p>
		Notifications from {SITE_NAME} are blocked in this browser’s settings. Allow them there, then come
		back to this page.
	</p>
{:else if push.state === 'off'}
	{#if member}
		<p>
			Mentions, replies, poll comments and announcements, and a weekly digest, sent to this device
			even with the site closed. You can change which once they’re on{moderator
				? ', and add reports from members'
				: ''}.
		</p>
		{#if account.pushing !== 'yes'}
			<p class="small muted">
				You’ll be sent to {account.server ?? 'your server'} first, to allow it.
			</p>
		{/if}
	{:else}
		<p>
			Announcements, sent to this device even with the site closed. You choose what else once
			they’re on.
		</p>
	{/if}
	<div class="row">
		<button
			class="btn"
			data-kind="primary"
			data-size="small"
			type="button"
			disabled={push.busy}
			onclick={() => push.turnOn()}
		>
			{push.busy ? 'Turning on…' : 'Turn on notifications'}
		</button>
	</div>
	<p class="small muted">
		Your browser asks first. They travel sealed through its own push service, which can’t read them.
	</p>
{:else if push.state === 'on'}
	<KindPicker
		kinds={push.kinds}
		bluesky
		{member}
		{moderator}
		signedIn={account.status === 'in'}
		busy={push.busy}
		roomsOften="once an hour at most"
		choose={(kinds) => push.choose(kinds)}
	/>

	{#if push.standing?.checking}
		<p class="small" role="status">Checking that this device is yours…</p>
	{:else if push.mine && push.kinds.some(personal)}
		<p class="small muted">
			This device is tied to your account, so it’s sent what’s about you. Signing out lets it go.
		</p>
	{:else if tiedElsewhere}
		<p class="small">
			This device is tied to another account.
			{#if account.status === 'in'}
				<button class="link" type="button" disabled={push.busy} onclick={() => push.tie()}>
					Tie it to yours instead
				</button>
			{/if}
		</p>
	{/if}
	{#if push.standing?.refused}
		<p class="small" role="alert">
			Your server’s proof wasn’t taken: {push.standing.refused}
			<button class="link" type="button" disabled={push.busy} onclick={() => push.tie()}>
				Try again
			</button>
		</p>
	{/if}
	{#if account.pushing === 'no' && account.status === 'in' && !push.mine}
		<p class="small muted">
			For what’s about you, you’ll be sent to {account.server ?? 'your server'} first, to allow it.
		</p>
	{/if}

	<div class="row">
		<button
			class="btn"
			data-size="small"
			type="button"
			disabled={push.busy}
			onclick={() => push.turnOff()}
		>
			Turn off on this device
		</button>
	</div>
	<p class="small muted">Reactions, votes and the rest stay in the bell.</p>
{/if}

{#if member && account.status === 'in' && account.pushing === 'no' && push.state !== 'unknown' && !(push.state === 'off' && push.reach === 'yes')}
	<p class="small muted">
		People aren’t notified when you mention them.
		<button class="link" type="button" onclick={() => account.allowPushing()}>Turn on</button>
	</p>
{/if}

{#if push.error}
	<p class="small" role="alert">{push.error}</p>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.link {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
</style>
