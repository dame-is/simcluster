<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { HOST } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { gistOf, hiddenOf } from '#lib/atproto/moderation.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import QueueItem from '#lib/moderation/QueueItem.svelte';
	import { pinnedUntil } from '#lib/talk/pins.ts';
	import { GROUP_URL, SITE_NAME } from '#lib/site.ts';
	import SignIn from '#lib/ui/SignIn.svelte';

	/**
	 * The back room, for the group's admins and moderators: reports from
	 * members, what the group has hidden and pinned in the rooms, and the
	 * member list with a way to put someone out. All of it is done as the
	 * group, through a sign-in as the group's own account
	 * (src/lib/atproto/moderation.svelte.ts). The page offers only what the
	 * group's host says each person's roles allow.
	 */

	const checking = $derived(access().kind === 'checking');
	const powers = $derived(moderation.powers);
	const asGroup = $derived(moderation.asGroup);
	const groupName = $derived(group.face?.displayName ?? 'the group');
	const console_ = new URL(GROUP_URL).host;
	const host = new URL(HOST.origin).host;

	/** What the group has hidden, latest first, each with what it is as far as the rooms still have it. */
	const hidden = $derived(
		hiddenOf(store.shared?.labels ?? []).map((item) => {
			const valid = store.shared?.peek(item.uri);
			return { item, gist: valid ? gistOf(valid, 160) : null };
		})
	);
	const pinned = $derived(
		(store.shared?.pins ?? []).map((pin) => {
			const valid = store.shared?.peek(pin.uri);
			return { pin, gist: valid ? gistOf(valid, 160) : null };
		})
	);
	const members = $derived(
		[...(group.members ?? [])].sort((a, b) =>
			nameOf(a.did).localeCompare(nameOf(b.did), undefined, { sensitivity: 'base' })
		)
	);

	/** The member whose Remove was pressed once: pressed again, they are put out. */
	let ejecting = $state<string | null>(null);

	$effect(() => {
		if (asGroup && powers.read && moderation.queue === null && !moderation.queueError) {
			untrack(() => void moderation.loadQueue());
		}
	});

	$effect(() => {
		if (powers.eject && group.members === null) untrack(() => void group.loadMembers());
	});

	async function eject(did: string) {
		if (ejecting !== did) {
			ejecting = did;
			return;
		}
		ejecting = null;
		await moderation.eject(did);
	}
</script>

<svelte:head>
	<title>Back room · {SITE_NAME}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Admins and moderators</p>
		<h1 class="display">Back room</h1>
		<p class="lede">
			Reports from members, what has been hidden in the rooms, and the member list. What you do here
			is done as {groupName}.
		</p>
	</section>

	{#if checking}
		<p role="status">
			<span class="sr-only">Reading what you can do in the group…</span>
			<i class="bone" aria-hidden="true"></i>
			<i class="bone" style:--bone-w="60%" aria-hidden="true"></i>
		</p>
	{:else if account.status !== 'in'}
		<SignIn line="This room is for the group’s admins and moderators. Sign in to come in." />
	{:else if !moderation.moderates}
		<section class="card">
			<h2>Not for your roles</h2>
			<p>
				The back room is for the group’s admins and moderators, and your roles in the group don’t
				include it. If something in the rooms is wrong, open its menu (the three dots beside it) and
				report it, and they’ll see it here. On the whiteboard, press it with the Move tool first.
			</p>
			<p class="small"><a href={resolve('/group')}>The group</a></p>
		</section>
	{:else}
		<section class="card" aria-labelledby="as-title">
			<h2 id="as-title">Acting as the group</h2>
			{#if asGroup}
				<p>
					You’re signed in as {groupName} as well as yourself. Hiding, resolving reports and putting someone
					out are done as the group, and the group’s host keeps a record that you did them.
				</p>
				<div class="row">
					<button
						class="btn"
						data-kind="quiet"
						type="button"
						disabled={account.busy}
						onclick={() => account.signOutOfGroup()}
					>
						Stop acting as the group
					</button>
				</div>
			{:else}
				<p>
					To act for the group, sign in as {groupName} at {host}. You prove it’s you with your own
					account there, and the host lets you do what your roles allow and nothing more. You stay
					signed in as yourself in the rooms.
				</p>
				<div class="row">
					<button
						class="btn"
						data-kind="primary"
						type="button"
						disabled={account.busy}
						onclick={() => account.signInAsGroup()}
					>
						{account.busy ? 'Opening…' : 'Sign in as the group'}
					</button>
				</div>
			{/if}
			{#if account.error}
				<p class="error" role="alert">{account.error}</p>
			{/if}
			{#if moderation.error}
				<p class="error" role="alert">{moderation.error}</p>
			{/if}
		</section>

		{#if powers.read}
			<section class="card" aria-labelledby="reports-title">
				<div class="title-row">
					<h2 id="reports-title">Reports</h2>
					{#if asGroup}
						<div class="tabs" role="group" aria-label="Which reports">
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={moderation.queueStatus === 'open'}
								onclick={() => moderation.loadQueue('open')}
							>
								Open
							</button>
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={moderation.queueStatus === 'resolved'}
								onclick={() => moderation.loadQueue('resolved')}
							>
								Resolved
							</button>
						</div>
					{/if}
				</div>
				{#if !asGroup}
					<p class="muted">Sign in as the group to read the reports.</p>
				{:else if moderation.queueError}
					<p class="error" role="alert">{moderation.queueError}</p>
					<div class="row">
						<button
							class="btn"
							data-size="small"
							type="button"
							onclick={() => moderation.loadQueue()}
						>
							Try again
						</button>
					</div>
				{:else if moderation.queue === null}
					<p role="status">
						<span class="sr-only">Reading the reports…</span>
						<i class="bone" aria-hidden="true"></i>
						<i class="bone" style:--bone-w="70%" aria-hidden="true"></i>
					</p>
				{:else if moderation.queue.length === 0}
					<p class="muted">
						{moderation.queueStatus === 'open'
							? 'Nothing is waiting. When a member reports something, it comes here.'
							: 'Nothing has been resolved yet.'}
					</p>
				{:else}
					<ol class="queue">
						{#each moderation.queue as subject (subject.subject)}
							<QueueItem {subject} />
						{/each}
					</ol>
					{#if moderation.queueMore}
						<div class="row">
							<button
								class="btn"
								data-size="small"
								type="button"
								disabled={moderation.queueLoading}
								onclick={() => moderation.loadQueue(moderation.queueStatus, true)}
							>
								{moderation.queueLoading ? 'Reading…' : 'More'}
							</button>
						</div>
					{/if}
				{/if}
				<p class="small muted">
					To be told when a report comes in, by Bluesky message or on this device, tick “Reports
					from members” under <a href={resolve('/settings/notifications')}>
						Notifications in Settings
					</a>.
				</p>
			</section>
		{/if}

		<section class="card" aria-labelledby="hidden-title">
			<h2 id="hidden-title">Hidden in the rooms</h2>
			{#if !powers.hide}
				<p class="small muted">
					Your roles don’t let you hide things in the rooms. An admin can give your role that in the
					group’s console.
				</p>
			{/if}
			{#if store.shared?.status !== 'live'}
				<p class="muted">The rooms aren’t open yet.</p>
			{:else if hidden.length === 0}
				<p class="muted">Nothing is hidden.</p>
			{:else}
				<ul class="hidden">
					{#each hidden as { item, gist } (item.uri)}
						<li>
							<div class="gist">
								<p>
									{#if gist}
										{gist.what}, by <b>{nameOf(gist.by)}</b>
									{:else}
										Something the rooms no longer have
									{/if}
								</p>
								{#if gist?.says}<p class="small says">{gist.says}</p>{/if}
								<p class="small muted">Hidden {timeAgo(item.at, clock.now)}</p>
							</div>
							{#if powers.hide && asGroup}
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									disabled={moderation.busy}
									onclick={() => moderation.unhide(item)}
								>
									Show again
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if powers.hide && !asGroup}
					<p class="small muted">Sign in as the group to show something again.</p>
				{/if}
			{/if}
		</section>

		<section class="card" aria-labelledby="pinned-title">
			<h2 id="pinned-title">Pinned in the rooms</h2>
			{#if !moderation.canPin}
				<p class="small muted">
					Your roles don’t let you pin things in the rooms. Pinning goes with hiding: an admin can
					give your role that in the group’s console.
				</p>
			{/if}
			{#if store.shared?.status !== 'live'}
				<p class="muted">The rooms aren’t open yet.</p>
			{:else if pinned.length === 0}
				<p class="muted">
					Nothing is pinned. Pin a line in the chat, a thread, a reply to a thread, or a poll from
					its “…” menu.
				</p>
			{:else}
				<ul class="hidden">
					{#each pinned as { pin, gist } (pin.uri)}
						<li>
							<div class="gist">
								<p>
									{#if gist}
										{gist.what}, by <b>{nameOf(gist.by)}</b>
									{:else}
										Something the rooms no longer have
									{/if}
								</p>
								{#if gist?.says}<p class="small says">{gist.says}</p>{/if}
								<p class="small muted">
									Pinned {timeAgo(pin.at, clock.now)}, {pinnedUntil(pin.until, clock.now)}.
									{#if gist?.href}<a href={gist.href}>Go to it</a>{/if}
								</p>
							</div>
							{#if moderation.canPin && asGroup}
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									disabled={moderation.busy}
									onclick={() => moderation.unpin(pin.uri)}
								>
									Unpin
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if moderation.canPin && !asGroup}
					<p class="small muted">Sign in as the group to unpin something.</p>
				{/if}
			{/if}
		</section>

		{#if powers.eject}
			<section class="card" aria-labelledby="members-title">
				<h2 id="members-title">Members</h2>
				{#if group.members === null}
					<p role="status">
						<span class="sr-only">Reading the member list…</span>
						<i class="bone" aria-hidden="true"></i>
					</p>
				{:else}
					<ul class="members">
						{#each members as member (member.did)}
							<li>
								<span class="who">
									<span class="name">{nameOf(member.did)}</span>
									{#if member.handle && member.handle !== nameOf(member.did)}
										<span class="small muted mono">@{member.handle}</span>
									{/if}
								</span>
								{#each member.roles.filter((role) => role !== 'member') as role (role)}
									<span class="pill">{role}</span>
								{/each}
								{#if member.did === account.did}
									<span class="small muted">You</span>
								{:else if asGroup}
									<button
										class={['btn', ejecting === member.did && 'danger']}
										data-kind={ejecting === member.did ? undefined : 'quiet'}
										data-size="small"
										type="button"
										disabled={moderation.busy}
										onclick={() => eject(member.did)}
										onblur={() => {
											if (ejecting === member.did) ejecting = null;
										}}
									>
										{ejecting === member.did ? 'Press again to put them out' : 'Put out'}
									</button>
								{/if}
							</li>
						{/each}
					</ul>
					<p class="small muted">
						Putting someone out ends their membership: they can’t read or write in the group’s
						spaces after that, and only an invitation brings them back.{asGroup
							? ''
							: ' Sign in as the group to do it.'}
					</p>
				{/if}
			</section>
		{/if}

		<p class="small muted foot">
			Roles, rules, invitations and the group’s profile are run in the group’s console at
			<a href={GROUP_URL}>{console_}</a>. It has its own moderation tools too.
		</p>
	{/if}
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

	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.tabs,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.error {
		color: var(--danger);
	}

	.queue {
		display: grid;
	}

	.hidden,
	.members {
		display: grid;
		gap: 12px;
	}

	.hidden li,
	.members li {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.gist,
	.who {
		display: grid;
		flex: 1;
		gap: 2px;
		min-width: 0;
	}

	.says {
		overflow-wrap: anywhere;
	}

	.name {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.danger {
		color: var(--danger);
		border-color: var(--danger-border);
	}

	@media (hover: hover) {
		.danger:hover {
			color: var(--danger);
			background: var(--danger-soft);
			border-color: var(--danger-border);
		}
	}

	.foot {
		padding-top: 8px;
	}
</style>
