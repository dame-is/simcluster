<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { openToAll } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { GROUP, HOST, ROOMS_TYPE } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { spaceless } from '#lib/atproto/spaceless.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, initials, inkColor, inkFor, onInk, timeAgo } from '#lib/data/text.ts';
	import { loadDirectory } from '#lib/directory/load.ts';
	import type { Member } from '#lib/directory/members.ts';
	import { ROOMS } from '#lib/rooms.ts';
	import {
		GROUP_NAME,
		GROUP_STANDING,
		GROUP_URL,
		INVITED_TIERS,
		REPO_URL,
		SITE_NAME,
		SPACELESS_URL,
		SITE_LINE
	} from '#lib/site.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	/**
	 * The group behind the site, as Atmosphere Groups has it: its profile and
	 * rules, the signed-in person's place in it (joining, confirming,
	 * leaving), and its members, for a member.
	 *
	 * The group is invite-only in the protocol's terms, but nobody applies
	 * and members can't invite (only the admin role can): the invitations go
	 * to the accounts with a label in INVITED_TIERS. So for someone who isn't
	 * invited, the page says how the label is come by rather than who to ask,
	 * and for someone who carries one, that their invitation is on its way.
	 * The sign-in screen (src/lib/ui/Arrival.svelte) says the same.
	 *
	 * Under the group's own line the page says what the group is not: it is
	 * the site's, and nobody has to be in it to be part of the simcluster
	 * (GROUP_STANDING in src/lib/site.ts). It is said to everyone, since the
	 * person it matters most to is the one with no invitation.
	 */

	const face = $derived(group.face);
	const standing = $derived(group.standing);
	const checking = $derived(
		account.status === 'starting' || (account.status === 'in' && group.loadedFor !== account.did)
	);
	/** A member whose server keeps no spaces: they can read the rooms, not write in them, and can't confirm. */
	const readOnly = $derived(spaceless.has(account.did));
	const isAdmin = $derived(!!standing?.roles.includes('admin'));
	const policy = $derived(face?.joinPolicy);
	const invite = $derived(group.invites[0]);

	const POLICY = {
		open: 'Anyone can join.',
		approval: 'Anyone can ask to join; the group decides.',
		invite: 'Members join by invitation.'
	} as const;
	const tiers = INVITED_TIERS.join(' or ');

	/** Their account in the saved list the Directory reads: null when it is not there, undefined until read. */
	let listed = $state<Member | null | undefined>(undefined);
	let listedFor: string | null = null;
	/** Signed in and not a member, with no invitation or request to show: what the card says then depends on the policy, and in an invite-only group on the label. */
	const outsider = $derived(
		!!standing && !standing.member && !standing.request && !group.invites.length
	);
	const labelled = $derived(!!listed && INVITED_TIERS.includes(listed.tier));

	// For someone signed in who is not a member, read the saved list, to know whether they carry a label.
	$effect(() => {
		const did = account.did;
		const wanted = outsider && policy === 'invite';
		untrack(() => {
			if (did !== listedFor) {
				listedFor = did;
				listed = undefined;
			}
			if (!did || !wanted || listed !== undefined) return;
			loadDirectory().then(
				(directory) => {
					if (account.did === did) listed = directory.members.find((m) => m.did === did) ?? null;
				},
				() => {
					if (account.did === did) listed = null;
				}
			);
		});
	});
	/** Whether the "You" card waits on the saved list before it says anything. */
	const reading = $derived(outsider && policy === 'invite' && listed === undefined);

	/** The rooms as a sentence names them: "chat, redth.at… and whiteboard". */
	const sentence = (names: string[]) =>
		names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
	/** What follows the i-th of n names in such a sentence. */
	const after = (i: number, n: number) => (i < n - 2 ? ', ' : i === n - 2 ? ' and ' : '.');
	const membersRooms = sentence(ROOMS.filter((room) => !openToAll(room)).map((room) => room.name));
	const openRooms = ROOMS.filter(openToAll);

	let message = $state('');
	// Leaving asks twice.
	let leaving = $state(false);

	const members = $derived(
		[...(group.members ?? [])].sort((a, b) =>
			nameOf(a.did).localeCompare(nameOf(b.did), undefined, { sensitivity: 'base' })
		)
	);
</script>

<svelte:head>
	<title>The group · {SITE_NAME}</title>
	<meta name="description" content={face?.description ?? SITE_LINE} />
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">An Atmosphere Group</p>
		<h1 class="display">{face?.displayName ?? GROUP_NAME}</h1>
		<p class="mono muted handle">@{face?.handle ?? GROUP.handle}</p>
		<p class="lede">{face?.description ?? SITE_LINE}</p>
		<p class="small">{GROUP_STANDING}</p>
		<p class="small muted">
			{#if policy === 'invite'}
				Invitations go to the accounts labelled {tiers} on Bluesky.
				<a href="{resolve('/about')}#joining">How the label works</a>.
			{:else if policy}
				{POLICY[policy]}
			{/if}
			{#if face?.memberCount !== undefined}
				{count(face.memberCount, 'member')}.
			{/if}
		</p>
	</section>

	<section class="card you" aria-labelledby="you-title">
		<h2 id="you-title">You</h2>

		<Skeleton ready={!checking && !reading} label="Checking your place in the group…">
			{#snippet bones()}
				<div class="stack">
					<p>
						<i class="bone"></i>
						<i class="bone" style:--bone-w="58%"></i>
					</p>
					<i class="bone" data-shape="block" style:--bone-w="9.5em" style:--bone-h="32px"></i>
				</div>
			{/snippet}

			<div class="stack">
				{#if account.status === 'out'}
					<SignIn
						framed={false}
						line="Sign in with your Bluesky or Atmosphere handle to see whether you’re a member, or to take up an invitation."
					/>
				{:else if !standing}
					<p>{group.error ?? 'Your place in the group could not be checked.'}</p>
					<button class="btn" data-size="small" onclick={() => group.loadStanding()}>
						Try again
					</button>
				{:else if standing.member}
					<p>
						You are a member, signed in as <strong>
							{account.name}
						</strong>{#if standing.roles.length}, with the {standing.roles.length === 1
								? 'role'
								: 'roles'}
							<span class="mono">{standing.roles.join(', ')}</span>{/if}.
					</p>
					{#if readOnly && !standing.confirmed}
						<p>
							A member usually confirms, which puts them on the member list. That is kept in a space
							on your own server, and yours, <strong>{account.server}</strong>, doesn’t keep spaces
							yet. You are a member all the same, and once it does, you can confirm here.
						</p>
					{:else if !standing.confirmed}
						<p>
							The group has added you. Confirm it to say you are in, which puts you on the member
							list the way the protocol counts it.
						</p>
						<div class="row">
							<button
								class="btn"
								data-kind="primary"
								disabled={group.busy}
								onclick={() => group.confirm()}
							>
								Confirm my membership
							</button>
						</div>
					{/if}
					<div class="row">
						<button
							class="btn"
							data-size="small"
							disabled={group.busy}
							onclick={() => {
								if (!leaving) return (leaving = true);
								leaving = false;
								void group.leave();
							}}
						>
							{leaving ? 'Press again to leave the group' : 'Leave the group'}
						</button>
						{#if leaving}
							<button
								class="btn"
								data-size="small"
								data-kind="quiet"
								onclick={() => (leaving = false)}
							>
								Stay
							</button>
						{/if}
					</div>
				{:else if standing.request}
					<p>
						You asked to join {timeAgo(Date.parse(standing.request.createdAt), clock.now)}. The
						group has not answered yet.
					</p>
					<div class="row">
						<button
							class="btn"
							data-size="small"
							disabled={group.busy}
							onclick={() => group.cancelRequest()}
						>
							Withdraw my request
						</button>
					</div>
				{:else if group.invites.length}
					<p>The group has invited you to join.</p>
					{#if invite?.message}<blockquote>{invite.message}</blockquote>{/if}
					<div class="row">
						<button
							class="btn"
							data-kind="primary"
							disabled={group.busy}
							onclick={() => group.join()}
						>
							Accept and join
						</button>
						<button
							class="btn"
							data-kind="quiet"
							disabled={group.busy}
							onclick={() => group.declineInvite()}
						>
							Turn it down
						</button>
					</div>
				{:else if policy === 'open' || policy === 'approval'}
					<p>
						{policy === 'open'
							? 'Anyone can join, and you’ll be in straight away.'
							: 'Ask to join and the group will decide.'}
					</p>
					<form
						class="join"
						onsubmit={(event) => {
							event.preventDefault();
							void group.join({ message });
						}}
					>
						{#if policy === 'approval'}
							<label class="label" for="join-message">A note for the group (if you like)</label>
							<textarea
								id="join-message"
								class="field"
								rows="2"
								maxlength="300"
								bind:value={message}></textarea>
						{/if}
						<div class="row">
							<button class="btn" data-kind="primary" type="submit" disabled={group.busy}>
								{policy === 'open' ? 'Join the group' : 'Ask to join'}
							</button>
						</div>
					</form>
				{:else if labelled && listed}
					<p>
						Your invitation hasn’t arrived yet. You’re in the Directory with the {listed.tier} label,
						so one is meant for you. When it comes, it will be here to accept, and the site will tell
						you the next time you open it.
					</p>
					<div class="row">
						<a
							class="btn"
							data-size="small"
							href={resolve('/directory/[account]', { account: listed.slug })}
						>
							See your card
						</a>
					</div>
				{:else}
					<p>
						No form to fill in: invites follow the labels, which come from who follows whom on
						Bluesky. So just hang out, follow people in the simcluster and chat with them. The
						labels are meant to be worked out again each month.
					</p>
					<div class="row">
						<a class="btn" data-size="small" href="{resolve('/about')}#joining">
							How the label works
						</a>
						<a class="btn" data-size="small" data-kind="quiet" href={resolve('/directory')}>
							Find people in the Directory
						</a>
					</div>
				{/if}

				{#if group.error && standing}<p class="small error" role="alert">{group.error}</p>{/if}
			</div>
		</Skeleton>
	</section>

	<section class="card" aria-labelledby="rooms-title">
		<h2 id="rooms-title">The rooms</h2>
		{#if checking}
			<!-- Which of the lines below is theirs is not known yet. The card above says what is waited for. -->
			<p aria-hidden="true">
				<i class="bone"></i>
				<i class="bone" style:--bone-w="74%"></i>
			</p>
		{:else if !standing?.member}
			<p>
				The {membersRooms} are for members only.
				{#if account.status !== 'in'}
					Sign in to see whether you’re one.
				{:else if group.invites.length}
					Accept your invitation to get in.
				{:else if policy === 'open' || policy === 'approval'}
					Join the group to get in.
				{/if}
				Open to everyone:
				{#each openRooms as room, i (room.id)}<a href={resolve(room.path)}>{room.name}</a>{after(
						i,
						openRooms.length
					)}{/each}
			</p>
		{:else if readOnly && (store.shared?.status === 'live' || store.shared?.status === 'error')}
			<p>
				You’re in, and you can read all of it. What a member writes in the rooms is kept on their
				own server, in the group’s rooms space, and yours doesn’t keep spaces yet, so you can’t
				write in them. <a href={SPACELESS_URL}>What works and what doesn’t</a>.
			</p>
		{:else if store.shared?.status === 'live' || store.shared?.status === 'error'}
			<p>
				You’re in. What you write in the rooms is kept in your own account, inside the group’s rooms
				space, and only members can read it. The group can take posts down.
			</p>
		{:else if store.shared?.status === 'missing'}
			<p>The group hasn’t opened its shared rooms yet. The map and the directory work already.</p>
		{:else if store.shared?.status === 'denied'}
			<p>{store.shared.error}</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					disabled={account.busy}
					onclick={() => account.signInAgain()}
				>
					Sign in again
				</button>
			</div>
		{:else}
			<!-- A member whose rooms are being read: the line that says they are in is on its way. -->
			<p role="status">
				<span class="sr-only">Opening the rooms…</span>
				<i class="bone" aria-hidden="true"></i>
				<i class="bone" style:--bone-w="74%" aria-hidden="true"></i>
			</p>
		{/if}
		{#if isAdmin && store.shared?.status === 'missing'}
			<p class="small">
				As an admin: the shared rooms need a space of type <code>{ROOMS_TYPE}</code>, key
				<code>self</code>, in the group, that the <code>member</code> role can read and write.
				<a href="{REPO_URL}/blob/main/docs/atproto.md">How to make it</a>.
			</p>
		{/if}
	</section>

	{#if face?.rules.length}
		<section class="card" aria-labelledby="rules-title">
			<h2 id="rules-title">Rules</h2>
			<ol class="rules">
				{#each face.rules as rule, i (i)}
					<li>
						<strong>{rule.title}</strong>
						{#if rule.text}<p class="small">{rule.text}</p>{/if}
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	{#if standing?.member}
		<section class="card" aria-labelledby="members-title">
			<h2 id="members-title">Members</h2>
			<Skeleton ready={group.members !== null} label="Reading the member list…">
				{#snippet bones()}
					<div class="stack">
						<ul class="members">
							{#each [9, 6.5, 11, 7.5, 8.5, 6] as w, i (i)}
								<li>
									<i class="bone" data-shape="disc" style:--bone-s="30px"></i>
									<span class="who"><i class="bone" style:--bone-w="{w}em"></i></span>
								</li>
							{/each}
						</ul>
					</div>
				{/snippet}

				<div class="stack">
					<ul class="members">
						{#each members as member (member.did)}
							<li>
								<span
									class="disc"
									style:--c={inkColor(inkFor(member.did))}
									style:--on={onInk(inkFor(member.did))}
									aria-hidden="true"
								>
									{initials(nameOf(member.did))}
								</span>
								<span class="who">
									<span class="name">{nameOf(member.did)}</span>
									{#if member.handle && member.handle !== nameOf(member.did)}
										<span class="small muted mono">@{member.handle}</span>
									{/if}
								</span>
								{#each member.roles.filter((role) => role !== 'member') as role (role)}
									<span class="pill">{role}</span>
								{/each}
							</li>
						{/each}
					</ul>
					<p class="small muted">Only members can see this list.</p>
				</div>
			</Skeleton>
		</section>
	{/if}

	<p class="small muted foot">
		The group lives at <a href={GROUP_URL}>{new URL(GROUP_URL).host}</a>, on the group host
		{new URL(HOST.origin).host}, where admins run it. Membership follows the
		<a href="https://atmospheregroups.org/spec/">Atmosphere Groups</a> draft, which is still in
		beta.
		<a href={resolve('/about')}>About the simcluster</a>.
	</p>
</div>

<style>
	.page {
		display: grid;
		gap: 20px;
		width: min(720px, calc(100% - 2 * var(--page-edge)));
		margin: 0 auto;
		padding: calc(40px + var(--inset-top)) 0 calc(64px + var(--dock-space));
	}

	.intro {
		display: grid;
		gap: 6px;
	}

	.kicker {
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-tertiary);
	}

	h1 {
		font-size: 2.4rem;
	}

	.lede {
		font-size: 1.1rem;
	}

	.card {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	h2 {
		font-size: 1.15rem;
	}

	/* What a card holds, where it is waited for: spaced as the card spaces things. */
	.stack {
		display: grid;
		gap: 12px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.join {
		display: grid;
		gap: 8px;
	}

	blockquote {
		padding-left: 12px;
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.error {
		color: var(--danger);
	}

	.rules {
		display: grid;
		gap: 10px;
		padding-left: 1.4em;
		list-style: decimal;
	}

	.members {
		display: grid;
		gap: 10px;
	}

	.members li {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.disc {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 30px;
		height: 30px;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--on);
		background: var(--c);
		border-radius: 50%;
	}

	.who {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.name {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	code {
		font-family: var(--font-mono, monospace);
		font-size: 0.92em;
	}

	.foot {
		padding-top: 8px;
	}
</style>
