<script lang="ts">
	import { resolve } from '$app/paths';
	import { isAdmin as admin, type Gate } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import type { Room } from '#lib/rooms.ts';
	import { GROUP_NAME, INVITED_TIERS, REPO_URL } from '#lib/site.ts';
	import BusyButton from './BusyButton.svelte';
	import Lock from './Lock.svelte';
	import SignIn from './SignIn.svelte';
	import Wip from './Wip.svelte';

	/**
	 * What a room shows to someone it does not let in, and what would let
	 * them in: signing in, joining the group, or (for a member) the group
	 * opening its rooms. A room still being built says that, to a member
	 * who isn't an admin (UNDER_CONSTRUCTION in src/lib/rooms.ts). While
	 * that is still being found out the room shows its bones instead
	 * (src/lib/ui/RoomShell.svelte).
	 */
	let {
		room,
		gate
	}: { room: Room; gate: Exclude<Gate, { kind: 'open' | 'checking' | 'opening' }> } = $props();

	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);
	const policy = $derived(group.face?.joinPolicy);
	const invited = $derived(group.invites.length > 0);
	const requested = $derived(!!group.standing?.request);
	const isAdmin = $derived(admin());
	const you = $derived(account.handle ? `@${account.handle}` : account.name);
	/** The room in a sentence: "the chat". redth.at is a name of its own. */
	const into = $derived(room.id === 'redthat' ? room.name : `the ${room.name.toLowerCase()}`);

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
		const title = 'This room is for members';
		const hi = `Hi ${you}!`;
		if (policy === 'open')
			return {
				title,
				text: `${hi} Anyone can join ${groupName}, and you’ll be in straight away.`,
				action: 'Join the group'
			};
		if (policy === 'approval')
			return {
				title,
				text: `${hi} Ask to join ${groupName} and the group will decide.`,
				action: 'Ask to join'
			};
		if (policy === 'invite')
			return {
				title,
				text: `${hi} Invites go to accounts labelled ${INVITED_TIERS.join(' or ')}, and the labels come from who follows whom.`,
				action: 'How to join'
			};
		return {
			title,
			text: `${hi} The group page says how ${groupName} takes members.`,
			action: 'The group'
		};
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
	{:else}
		<div class="note">
			{#if gate.kind === 'building'}
				<p class="badge mono"><Wip size={13} /> Under construction</p>
			{:else}
				<p class="badge mono"><Lock size={13} /> Members only</p>
			{/if}
			{#if gate.kind === 'building'}
				<h2 class="display">Still being built</h2>
				<p>
					{room.name} isn’t open yet. While it’s being built, only {groupName}’s admins can come in,
					to try it out. It opens to members once it’s ready.
				</p>
			{:else if gate.kind === 'outsider'}
				<h2 class="display">{outsider.title}</h2>
				<p>{outsider.text}</p>
				{#if invited && group.invites[0]?.message}<blockquote>
						{group.invites[0].message}
					</blockquote>{/if}
				<div class="row">
					{#if invited}
						<BusyButton
							label="Accept and join"
							doing="Joining"
							busy={group.busy}
							data-kind="primary"
							type="button"
							onclick={() => group.join()}
						/>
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
						onclick={() => account.signInAgain()}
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

	@media (max-width: 760px) {
		.locked {
			grid-template-columns: minmax(0, 1fr);
			gap: calc(var(--cell) / 2);
			padding-block: calc(var(--cell) / 2);
		}
	}
</style>
