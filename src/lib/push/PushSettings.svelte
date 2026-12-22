<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import { PERSONAL, type Kind } from './config.ts';
	import { push } from './push.svelte.ts';

	/**
	 * Notifications on this device, for the Notifications page under Settings
	 * (src/routes/settings/notifications, docs/push.md): turning them on and
	 * off, which kinds, and whose they are. Each device is its own: turning
	 * them on on a phone doesn't turn them on on a computer, since each
	 * browser holds its own subscription.
	 */

	const KIND_TEXT: Record<Kind, { name: string; about: string }> = {
		rooms: {
			name: 'The rooms',
			about:
				'Mentions, calls to the chat with @@, replies to you there and comments on your polls. It says who and where, not what they wrote.'
		},
		announcements: {
			name: 'Announcements',
			about: 'What the site’s announcers post for everyone.'
		},
		bluesky: {
			name: 'Bluesky, from the cluster',
			about:
				'Replies, mentions, quotes and new follows from accounts in the cluster. Not likes or reposts.'
		}
	};

	/** The kinds as they would be with one changed. */
	const toggled = (kind: Kind, on: boolean): Kind[] =>
		on ? [...push.kinds.filter((k) => k !== kind), kind] : push.kinds.filter((k) => k !== kind);

	const tiedElsewhere = $derived(!!push.standing?.did && push.standing.did !== account.did);
	const member = $derived(access().kind === 'member');
	/** Whether a kind can be chosen here: one about the person needs them signed in, and the rooms a member. */
	const choosable = (kind: Kind) =>
		!PERSONAL.includes(kind) || (account.status === 'in' && (kind !== 'rooms' || member));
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
			Mentions and replies in the rooms, and announcements, sent to this device even with the site
			closed. You choose which once they’re on.
		</p>
		{#if account.pushing !== 'yes'}
			<p class="small muted">
				The first time, {account.server ?? 'your server'} asks you to let this site ask it for two proofs:
				that this device is yours, and that what you write in the rooms is from you, so the people you
				mention are told too.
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
	<fieldset class="kinds">
		<legend class="small muted">Send this device</legend>
		{#each Object.entries(KIND_TEXT) as [id, text] (id)}
			{const kind = $derived(id as Kind)}
			{const personal = $derived(PERSONAL.includes(kind))}
			<label class="kind">
				<input
					type="checkbox"
					checked={push.kinds.includes(kind)}
					disabled={push.busy || !choosable(kind)}
					onchange={async (event) => {
						const box = event.currentTarget;
						await push.choose(toggled(kind, box.checked));
						// Not kept (refused, or off to their server to allow it): show what is.
						box.checked = push.kinds.includes(kind);
					}}
				/>
				<span>
					<strong>{text.name}</strong>
					<span class="small">{text.about}</span>
					{#if personal && account.status !== 'in'}
						<span class="small muted">Sign in to choose this: it’s about your account.</span>
					{:else if kind === 'rooms' && !member}
						<span class="small muted">For members of the group.</span>
					{/if}
				</span>
			</label>
		{/each}
	</fieldset>

	{#if push.standing?.checking}
		<p class="small" role="status">Checking that this device is yours…</p>
	{:else if push.mine && push.kinds.some((k) => PERSONAL.includes(k))}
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
			Choosing what’s about you sends you to {account.server ?? 'your server'} first, to let this site
			ask it for proof that this device is yours and that what you write in the rooms is from you, and
			nothing else.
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
	<p class="small muted">Reactions, votes, new threads and the rest stay in the bell.</p>
{/if}

{#if member && account.status === 'in' && account.pushing === 'no' && push.state !== 'unknown' && !(push.state === 'off' && push.reach === 'yes')}
	<p class="small muted">
		The people you mention in the rooms are told only once you let this site ask
		{account.server ?? 'your server'} for proof that it’s you.
		<button class="link" type="button" onclick={() => account.allowPushing()}>Allow it</button>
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

	.kinds {
		display: grid;
		gap: 10px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.kinds legend {
		margin-bottom: 6px;
		padding: 0;
	}

	.kind {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 10px;
		align-items: start;
	}

	.kind input {
		margin-top: 0.25em;
	}

	.kind > span {
		display: grid;
		gap: 2px;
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
