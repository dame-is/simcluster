<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { defaultKinds } from '#lib/push/config.ts';
	import KindPicker from '#lib/push/KindPicker.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { Messages } from './dm.svelte.ts';
	import { MESSAGE_KINDS } from './dm.ts';
	import InTheWay from './InTheWay.svelte';
	import Sender from './Sender.svelte';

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
	const moderator = $derived(moderation.powers.read);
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
	<Setting name="Bluesky DMs" id="bluesky-messages">
		{#if !messages.now}
			{#if messages.error}
				<div class="row">{@render button('Look again', () => messages.start(account.did))}</div>
			{:else}
				<p class="muted">Looking…</p>
			{/if}
		{:else if !kinds.length}
			<p>
				{member
					? 'Get a Bluesky DM for mentions, replies, poll comments and announcements, and a weekly digest.'
					: 'Get a Bluesky DM for announcements.'}
				Follow <Sender from={messages.from} /> first, so it can reach you.
				{#if moderator}
					You can change which once they’re on, and add reports from members.
				{:else if member}
					You can change which once they’re on.
				{/if}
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
			<p class="small muted">
				<Sender from={messages.from} /> DMs you about these.
				{#if member}
					Three a day at most, not counting
					{moderator ? 'announcements, digests and reports.' : 'announcements and digests.'}
				{/if}
			</p>
			<KindPicker
				{kinds}
				{member}
				{moderator}
				signedIn
				busy={messages.busy}
				roomsOften="with your other DMs or once a day"
				choose={(chosen) => messages.choose(MESSAGE_KINDS.filter((k) => chosen.includes(k)))}
			/>
			<div class="row">{@render button('Turn off', () => messages.choose([]))}</div>
		{:else}
			<p><InTheWay {standing} from={messages.from} /></p>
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
