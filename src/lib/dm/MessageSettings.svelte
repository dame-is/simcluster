<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import Setting from '#lib/settings/Setting.svelte';
	import { Messages } from './dm.svelte.ts';
	import { offered, type MessageKind } from './dm.ts';

	/**
	 * Bluesky messages, for the Notifications page under Settings
	 * (docs/messages.md): on or off, what they are about, and what is in the
	 * way when Bluesky won't let one through. There is no card at all while
	 * the consumer isn't sending them, or for someone who isn't signed in.
	 */

	const NAMES: Record<MessageKind, string> = {
		rooms: 'Mentions and replies',
		announcements: 'Announcements'
	};

	const messages = new Messages();
	$effect(() => {
		void messages.start(account.status === 'in' ? account.did : null);
	});

	const kinds = $derived(messages.now?.kinds ?? []);
	const standing = $derived(messages.now?.standing);
	const choices = $derived(offered(access().kind === 'member'));
	const note = $derived(
		account.pushing === 'no'
			? `You’ll be sent to ${account.server ?? 'your server'} first, to allow it.`
			: choices.includes('rooms')
				? 'Bluesky can read them, so they don’t say who wrote to you or what.'
				: null
	);
	/** Ask for what they have, or for everything they can have when that is nothing. */
	const again = () => messages.choose(kinds.length ? kinds : choices);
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
				{choices.includes('rooms')
					? 'Get a message on Bluesky for mentions, replies and announcements.'
					: 'Get a message on Bluesky for announcements.'}
				Follow {@render sender()} first, so it can reach you.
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
			<fieldset class="kinds" disabled={messages.busy}>
				<legend class="small muted">{@render sender()} messages you about</legend>
				{#each choices as kind (kind)}
					<label>
						<input
							type="checkbox"
							checked={kinds.includes(kind)}
							onchange={async (event) => {
								const box = event.currentTarget;
								await messages.choose(
									box.checked ? [...kinds, kind] : kinds.filter((k) => k !== kind)
								);
								// Not kept: show what is.
								box.checked = kinds.includes(kind);
							}}
						/>
						{NAMES[kind]}
					</label>
				{/each}
			</fieldset>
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

	.kinds {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.kinds legend {
		margin-bottom: 6px;
		padding: 0;
	}

	label {
		display: flex;
		gap: 10px;
		align-items: center;
	}
</style>
