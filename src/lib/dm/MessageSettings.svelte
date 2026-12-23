<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { defaultKinds } from '#lib/push/config.ts';
	import KindPicker from '#lib/push/KindPicker.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { Messages } from './dm.svelte.ts';
	import { MESSAGE_KINDS } from './dm.ts';

	/**
	 * Bluesky messages, for the Notifications page under Settings
	 * (docs/messages.md): on or off, what they are about, and what is in the
	 * way when Bluesky won't let one through. There is no card at all while
	 * the consumer isn't sending them, or for someone who isn't signed in.
	 */

	const messages = new Messages();
	$effect(() => {
		void messages.start(account.status === 'in' ? account.did : null);
	});

	const kinds = $derived(messages.now?.kinds ?? []);
	const standing = $derived(messages.now?.standing);
	const member = $derived(access().kind === 'member');
	const note = $derived(
		account.pushing === 'no'
			? `You’ll be sent to ${account.server ?? 'your server'} first, to allow it.`
			: member
				? 'Bluesky can read them, so they don’t say who wrote to you or what.'
				: null
	);
	/** Ask for what they have, or for the usual when that is nothing. */
	const again = () => messages.choose(kinds.length ? kinds : defaultKinds(member));
</script>

{#snippet sender()}<a
		href={client.link(`https://bsky.app/profile/${messages.from}`)}
		target="_blank"
		rel="noreferrer"
	>
		@{messages.from}
	</a>{/snippet}

{#snippet button(words: string, press: () => void, primary = false)}
	<button
		class="btn"
		data-kind={primary ? 'primary' : undefined}
		data-size="small"
		type="button"
		disabled={messages.busy}
		onclick={press}
	>
		{words}
	</button>
{/snippet}

{#if messages.from && account.status === 'in'}
	<Setting name="Bluesky messages" id="bluesky-messages">
		{#if !messages.now}
			{#if messages.error}
				<div class="row">{@render button('Look again', () => messages.start(account.did))}</div>
			{:else}
				<p class="muted">Looking…</p>
			{/if}
		{:else if !kinds.length}
			<p>
				{member
					? 'Get a message on Bluesky for mentions, replies and announcements.'
					: 'Get a message on Bluesky for announcements.'}
				Follow {@render sender()} first, so it can reach you.
				{#if member}You can change which once they’re on.{/if}
			</p>
			<div class="row">
				{@render button(messages.busy ? 'Turning on…' : 'Turn on', again, true)}
			</div>
			{#if note}<p class="small muted">{note}</p>{/if}
		{:else if standing === 'stopped'}
			<p>You replied STOP, so these are off.</p>
			<div class="row">
				{@render button(messages.busy ? 'Turning on…' : 'Turn on again', again, true)}
			</div>
		{:else if standing === 'ok'}
			<p class="small muted">{@render sender()} messages you about:</p>
			<KindPicker
				{kinds}
				{member}
				signedIn
				busy={messages.busy}
				choose={(chosen) => messages.choose(MESSAGE_KINDS.filter((k) => chosen.includes(k)))}
			/>
			<div class="row">{@render button('Turn off', () => messages.choose([]))}</div>
		{:else}
			<p>
				{#if standing === 'follow'}
					{@render sender()} can’t message you until you follow it.
				{:else if standing === 'off'}
					{@render sender()} can’t message you: messages are off in your Bluesky settings.
				{:else if standing === 'blocked'}
					{@render sender()} can’t message you: there’s a block between you.
				{:else}
					{@render sender()} hasn’t been able to message you yet.
				{/if}
			</p>
			<div class="row">
				{@render button(messages.busy ? 'Checking…' : 'Check again', again, true)}
				{@render button('Turn off', () => messages.choose([]))}
			</div>
		{/if}
		{#if messages.error}<p class="small" role="alert">{messages.error}</p>{/if}
	</Setting>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
