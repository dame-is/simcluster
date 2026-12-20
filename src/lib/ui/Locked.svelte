<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Gate } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import type { Room } from '#lib/rooms.ts';
	import { REPO_URL } from '#lib/site.ts';
	import Lock from './Lock.svelte';
	import SignIn from './SignIn.svelte';

	/**
	 * What a room shows to someone it does not let in yet, and what would let
	 * them in: signing in, joining the group, or (for a member) the group
	 * opening its rooms.
	 */
	let { room, gate }: { room: Room; gate: Exclude<Gate, { kind: 'open' }> } = $props();

	const groupName = $derived(group.face?.displayName ?? 'simcluster');
	const policy = $derived(group.face?.joinPolicy);
	const invited = $derived(group.invites.length > 0);
	const requested = $derived(!!group.standing?.request);
	const isAdmin = $derived(!!group.standing?.roles.includes('admin'));
	const you = $derived(account.handle ? `@${account.handle}` : account.name);
	const into = $derived(`the ${room.name.toLowerCase()}`);

	/** For someone signed in who is not a member: what to say, and what to press. */
	const outsider = $derived.by(() => {
		if (invited)
			return {
				title: 'You’re invited',
				text: `${groupName} has invited you to join. Accept, and the rooms open to you.`,
				action: 'The group'
			};
		if (requested)
			return {
				title: 'Your request is waiting',
				text: `You’ve asked to join ${groupName}. The rooms open to you once the group lets you in.`,
				action: 'The group'
			};
		const lead = `You’re signed in as ${you}, but you’re not a member of ${groupName} yet.`;
		if (policy === 'open')
			return { title: 'Members only', text: `${lead} Anyone can join.`, action: 'Join the group' };
		if (policy === 'approval')
			return {
				title: 'Members only',
				text: `${lead} Ask to join, and the group will decide.`,
				action: 'Ask to join'
			};
		if (policy === 'invite')
			return {
				title: 'Members only',
				text: `${lead} Members join by invitation, so someone in the group would need to invite you.`,
				action: 'About the group'
			};
		return { title: 'Members only', text: lead, action: 'How to join' };
	});
</script>

<div class="locked" data-kind={gate.kind}>
	{#if gate.kind === 'out'}
		<div class="note">
			<p class="badge mono"><Lock size={13} /> Members only</p>
			<h2 class="display">This room is for members</h2>
			<p>
				{room.name} is one of {groupName}’s private rooms. Sign in to come in, or to see how to join
				if you aren’t a member yet.
			</p>
			<p class="small muted">
				New here? <a href={resolve('/about')}>What the simcluster is</a> and
				<a href={resolve('/group')}>the group</a> are open to everyone.
			</p>
		</div>
		<div class="card-side">
			<SignIn line="Sign in with your Bluesky or Atmosphere handle to come into {into}." />
		</div>
	{:else if gate.kind === 'checking' || gate.kind === 'opening'}
		<div class="note quiet" aria-live="polite">
			<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
			<p>{gate.kind === 'opening' ? 'Opening the rooms…' : gate.text}</p>
		</div>
	{:else}
		<div class="note">
			<p class="badge mono"><Lock size={13} /> Members only</p>
			{#if gate.kind === 'outsider'}
				<h2 class="display">{outsider.title}</h2>
				<p>{outsider.text}</p>
				{#if invited && group.invites[0]?.message}<blockquote>
						{group.invites[0].message}
					</blockquote>{/if}
				<div class="row">
					{#if invited}
						<button
							class="btn"
							data-kind="primary"
							type="button"
							disabled={group.busy}
							onclick={() => group.join()}
						>
							{group.busy ? 'Joining…' : 'Accept and join'}
						</button>
					{:else}
						<a class="btn" data-kind="primary" href={resolve('/group')}>{outsider.action}</a>
					{/if}
					<button
						class="btn"
						data-kind="quiet"
						type="button"
						disabled={account.busy}
						onclick={() => account.signOut()}
					>
						Not you? Sign out
					</button>
				</div>
				{#if group.error}<p class="small error" role="alert">{group.error}</p>{/if}
			{:else if gate.kind === 'unknown'}
				<h2 class="display">We couldn’t check your membership</h2>
				<p>{gate.error}</p>
				<div class="row">
					<button
						class="btn"
						data-kind="primary"
						type="button"
						disabled={group.busy}
						onclick={() => group.loadStanding()}
					>
						Try again
					</button>
					<a class="btn" href={resolve('/group')}>The group</a>
				</div>
			{:else if gate.kind === 'closed'}
				<h2 class="display">Not open yet</h2>
				<p>
					{groupName} hasn’t opened its shared rooms yet. Once it does, what members write in {into}
					is shared between them, and nobody else can read it.
				</p>
				{#if isAdmin}
					<p class="small">
						As an admin, you can open them: the group needs its rooms space.
						<a href="{REPO_URL}/blob/main/docs/atproto.md">How to make it</a>.
					</p>
				{/if}
				<div class="row"><a class="btn" href={resolve('/group')}>The group</a></div>
			{:else if gate.kind === 'denied'}
				<h2 class="display">One more step</h2>
				<p>{gate.error}</p>
				<div class="row">
					<button
						class="btn"
						data-kind="primary"
						type="button"
						disabled={account.busy}
						onclick={() => account.signIn(account.handle ?? account.did ?? '')}
					>
						Sign in again
					</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.locked {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 380px);
		align-items: start;
		gap: var(--cell);
		padding-block: var(--cell);
	}

	.locked:not([data-kind='out']) {
		grid-template-columns: minmax(0, 560px);
	}

	.note {
		display: grid;
		gap: 14px;
		align-content: start;
		max-width: 34em;
	}

	.badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		justify-self: start;
		padding: 4px 9px;
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 600;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) 12%, var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--room) 45%, var(--bg-elevated));
		border-radius: var(--radius-pill);
	}

	h2 {
		font-size: clamp(1.6rem, 4cqw, 2.3rem);
		line-height: 1.08;
	}

	.note > p:not(.badge) {
		color: var(--text-secondary);
	}

	blockquote {
		margin: 0;
		padding-left: 12px;
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--danger);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}

	.quiet {
		display: flex;
		align-items: center;
		gap: 12px;
		color: var(--text-secondary);
	}

	.dots {
		display: inline-flex;
		gap: 4px;
	}

	.dots i {
		width: 6px;
		height: 6px;
		background: var(--room);
		border-radius: 50%;
		animation: blink 1.2s infinite ease-in-out;
	}

	.dots i:nth-child(2) {
		animation-delay: 0.15s;
	}

	.dots i:nth-child(3) {
		animation-delay: 0.3s;
	}

	@keyframes blink {
		0%,
		80%,
		100% {
			opacity: 0.25;
		}
		40% {
			opacity: 1;
		}
	}

	@media (max-width: 760px) {
		.locked {
			grid-template-columns: minmax(0, 1fr);
			gap: calc(var(--cell) / 2);
			padding-block: calc(var(--cell) / 2);
		}
	}
</style>
