<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { away } from '#lib/away/away.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import InTheWay from '#lib/dm/InTheWay.svelte';
	import Sender from '#lib/dm/Sender.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import { summons } from '#lib/talk/summons.svelte.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { defaultKinds } from './config.ts';
	import { offer } from './offer.svelte.ts';
	import type { Way } from './offer.ts';
	import { push } from './push.svelte.ts';

	/**
	 * The card that offers a member notifications, once: what they would be
	 * told of, ticked already, how it reaches them (a Bluesky DM, this device, or
	 * both), one button to turn it on and one to say no. An admin or moderator is
	 * offered reports from members as well.
	 * ./offer.svelte.ts has when, and does it. Everything finer is under
	 * Settings. For someone who joined before there were any, it says they are new.
	 *
	 * It waits for the welcome (src/lib/ui/Arrival.svelte), and the tour that
	 * would open after the welcome waits for it (src/lib/ui/Header.svelte). It
	 * waits too for anything else that is open, and while someone is typing.
	 *
	 * A press beside it does nothing, since it comes up by itself and a press
	 * meant for the page would answer it. Escape is No thanks.
	 */

	const uid = $props.id();
	type Offered = ReturnType<typeof defaultKinds>[number];
	const usual = $derived(defaultKinds(true, moderation.powers.read));
	const NAMES: Record<Offered, string> = {
		mentions: 'Mentions',
		reports: 'Reports from members',
		announcements: 'Announcements',
		'digest:weekly': 'A weekly digest of what you missed'
	};
	const WAYS: Record<Way, string> = { bluesky: 'Bluesky DM', device: 'This device' };

	let dialog = $state<HTMLDialogElement>();
	/** What they have unticked: what is offered can grow once the group's host has said what their roles are. */
	let unticked = $state<readonly Offered[]>([]);
	const ticked = $derived(usual.filter((kind) => !unticked.includes(kind)));
	let picked = $state<Way[]>(['bluesky']);

	const messages = $derived(offer.messages);
	const ways = $derived(offer.ways);
	/** What is ticked, or the only one there is, which has no tick. */
	const chosen = $derived(ways.length > 1 ? ways.filter((w) => picked.includes(w)) : ways);
	const busy = $derived(messages.busy || push.busy);
	const error = $derived((chosen.includes('device') && push.error) || messages.error);
	/** Messages are on, and something of theirs on Bluesky stops one reaching them. */
	const stuck = $derived(
		offer.tried && !!messages.now?.kinds.length && messages.now.standing !== 'ok'
	);

	$effect(() => {
		const did = offer.who;
		untrack(() => void offer.look(did));
	});
	$effect(() => offer.settled());

	const typing = () =>
		!!document.activeElement?.matches('input, textarea, select, [contenteditable]');
	$effect(() => {
		if (offer.up || !offer.due) return;
		if (group.welcome || tour.open || away.open || summons.waiting.length) return;
		// What isn't state is looked at again on the next page, and at each tick of the clock.
		void page.url.pathname;
		void clock.now;
		untrack(() => {
			if (typing() || document.querySelector('dialog[open], [popover]:popover-open')) return;
			offer.up = true;
		});
	});

	$effect(() => {
		if (offer.up && !dialog?.open) dialog?.showModal();
		else if (!offer.up && dialog?.open) dialog.close();
	});
	// Signed out under it, or gone back to a page it keeps out of: not an answer.
	$effect(() => {
		if (!offer.who) offer.up = false;
	});
</script>

<svelte:document
	onvisibilitychange={() => {
		// Back from following it, most likely.
		if (offer.up && stuck && !busy && document.visibilityState === 'visible') void offer.again();
	}}
/>

<dialog
	class="offer drop"
	aria-labelledby="{uid}-title"
	bind:this={dialog}
	onclose={() => {
		if (offer.up) offer.close();
	}}
>
	<div class="scroll" {@attach fades}>
		<!-- svelte-ignore a11y_autofocus -->
		<h2 id="{uid}-title" class="display" tabindex="-1" autofocus>
			{stuck ? 'One more step' : offer.news ? 'New: notifications' : 'Turn on notifications?'}
		</h2>
		{#if stuck}
			<p><InTheWay standing={messages.now?.standing} from={messages.from ?? SITE_NAME} /></p>
			<div class="row">
				{#if messages.now?.standing === 'follow'}
					<a
						class="btn"
						data-kind="primary"
						href={client.link(`https://bsky.app/profile/${messages.from}`)}
						target="_blank"
						rel="noreferrer"
					>
						Follow
					</a>
				{/if}
				<button class="btn" type="button" disabled={busy} onclick={() => offer.again()}>
					{busy ? 'Checking…' : 'Check again'}
				</button>
				<button class="btn" data-kind="quiet" type="button" onclick={() => offer.close()}>
					Later
				</button>
			</div>
		{:else}
			<p>For when you’re not on the site.</p>
			<fieldset disabled={busy}>
				<legend class="sr-only">What to be told of</legend>
				{#each usual as kind (kind)}
					<label>
						<input
							type="checkbox"
							checked={!unticked.includes(kind)}
							onchange={(event) => {
								const rest = unticked.filter((one) => one !== kind);
								unticked = event.currentTarget.checked ? rest : [...rest, kind];
							}}
						/>
						<span>{NAMES[kind]}</span>
					</label>
				{/each}
			</fieldset>
			{#if ways.length > 1}
				<fieldset class="ways" disabled={busy}>
					<legend class="sr-only">How they reach you</legend>
					{#each ways as id (id)}
						<label>
							<input type="checkbox" value={id} bind:group={picked} />
							<span>{WAYS[id]}</span>
						</label>
					{/each}
				</fieldset>
			{/if}
			<!-- About what they could pick, not what is ticked, so the card doesn't move under a tick. -->
			<p class="small muted">
				{#if offer.refused}
					Notifications from {SITE_NAME} are blocked in this browser’s settings.
				{/if}
				{#if ways.includes('bluesky') && messages.from}
					Bluesky DMs come from <Sender from={messages.from} />.
				{/if}
				{#if ways.includes('device')}
					For this device, your browser asks first.
				{/if}
				{#if ways.length && account.pushing === 'no'}
					You’ll be sent to {account.server ?? 'your server'} first, to allow it.
				{/if}
				Change these any time in Settings.
			</p>
			{#if error}<p class="small" role="alert">{error}</p>{/if}
			<div class="row">
				<button
					class="btn"
					data-kind="primary"
					type="button"
					disabled={busy || !chosen.length || !ticked.length}
					onclick={() => offer.turnOn(chosen, ticked)}
				>
					{busy ? 'Turning on…' : 'Turn on'}
				</button>
				<button class="btn" data-kind="quiet" type="button" onclick={() => offer.close()}>
					{offer.some && !busy ? 'Close' : 'No thanks'}
				</button>
			</div>
		{/if}
	</div>
</dialog>

<style>
	.offer {
		width: min(400px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 0;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.offer[open] {
		display: flex;
		flex-direction: column;
	}

	.offer::backdrop {
		background: var(--veil);
	}

	.scroll {
		display: grid;
		gap: 14px;
		min-height: 0;
		padding: 22px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	h2 {
		font-size: clamp(1.4rem, 5vw, 1.7rem);
		line-height: 1.1;
		outline: none;
	}

	fieldset {
		display: grid;
		gap: 10px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	label {
		display: flex;
		gap: 10px;
		align-items: baseline;
	}

	input {
		accent-color: var(--text-accent);
	}

	.ways {
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.ways label {
		align-items: center;
		min-height: 44px;
		padding: 0 12px;
		font-weight: 600;
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-control);
	}

	.ways label:has(:checked) {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}
</style>
