<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { HOST } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { gistOf, hiddenOf } from '#lib/atproto/moderation.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import {
		partOf,
		partSearch,
		partsFor,
		sortQueue,
		tally,
		type PartId
	} from '#lib/moderation/backroom.ts';
	import Labelled from '#lib/moderation/Labelled.svelte';
	import MemberList from '#lib/moderation/MemberList.svelte';
	import Queue from '#lib/moderation/Queue.svelte';
	import { waitingReports } from '#lib/moderation/waiting.svelte.ts';
	import { pinnedUntil } from '#lib/talk/pins.ts';
	import { GROUP_URL, SITE_NAME } from '#lib/site.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import { thumb } from '#lib/ui/motion.ts';
	import SignIn from '#lib/ui/SignIn.svelte';

	/**
	 * The back room, for the group's admins and moderators: reports from
	 * members, what the group has hidden and pinned in the rooms, and the
	 * member list with a way to put someone out. All of it is done as the
	 * group, through a sign-in as the group's own account
	 * (src/lib/atproto/moderation.svelte.ts). The page offers only what the
	 * group's host says each person's roles allow.
	 *
	 * It shows one of those parts at a time (src/lib/moderation/backroom.ts
	 * has which, and the address names it: `/backroom?show=members`). The
	 * parts are a row of tiles under the heading, each with its count, and on
	 * a phone they are on the dock, so the way to another part is in reach
	 * from the foot of a long list. The parts themselves are in
	 * src/lib/moderation: Queue.svelte, Labelled.svelte and MemberList.svelte.
	 * What was done, with Undo, and what went wrong are said at the foot of
	 * the window (ModNote.svelte there), where they show however far down
	 * the page is.
	 */

	const checking = $derived(access().kind === 'checking');
	const powers = $derived(moderation.powers);
	const asGroup = $derived(moderation.asGroup);
	const groupName = $derived(group.face?.displayName ?? 'the group');
	const console_ = new URL(GROUP_URL).host;
	const host = new URL(HOST.origin).host;

	const parts = $derived(partsFor(powers));
	const open = $derived(partOf(page.url.search, parts));
	const roomsOpen = $derived(store.shared?.status === 'live');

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

	/**
	 * How many each part has, for its tile: a count, null where it can't be
	 * known from here (the reports, without the group's sign-in), or undefined
	 * while it is on its way. The reports count what members reported and
	 * nobody has resolved: from the open list while that is what is read, and
	 * otherwise from the count the bell keeps (waiting.svelte.ts), once that
	 * has been read.
	 */
	const counts = $derived.by((): Record<PartId, string | null | undefined> => {
		let reports: string | null | undefined = null;
		if (asGroup && moderation.queueStatus !== 'open') {
			reports = waitingReports.known ? tally(waitingReports.list.length) : undefined;
		} else if (asGroup && moderation.queue) {
			reports = tally(sortQueue(moderation.queue).reported.length, !!moderation.queueMore);
		} else if (asGroup && !moderation.queueError) reports = undefined;
		return {
			reports,
			hidden: roomsOpen ? tally(hidden.length) : undefined,
			pinned: roomsOpen ? tally(pinned.length) : undefined,
			members: group.members ? tally(group.members.length) : group.membersFailed ? null : undefined
		};
	});

	$effect(() => {
		if (asGroup && powers.read && moderation.queue === null && !moderation.queueError) {
			untrack(() => void moderation.loadQueue());
		}
	});

	$effect(() => {
		if (powers.eject && group.members === null && !group.membersFailed) {
			untrack(() => void group.loadMembers());
		}
	});

	/** The part that is open, on the page. */
	let showing = $state<HTMLElement>();

	/**
	 * Open another part, in place. The address changes with it, so a reload
	 * or the way back comes to the same part. Pressed from the dock with the
	 * page scrolled down a list, the part is brought to its start.
	 */
	async function show(id: PartId) {
		if (id === open) return;
		await goto(`${resolve('/backroom')}${partSearch(id, parts)}`, {
			replaceState: true,
			reset: false
		});
		if (showing && showing.getBoundingClientRect().top < 0) {
			showing.scrollIntoView({ block: 'start', behavior: 'instant' });
		}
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
			Reports from members, what the group has hidden and pinned in the rooms, and who is in it.
		</p>
	</section>

	{#if checking}
		<div class="card waiting" role="status">
			<span class="sr-only">Reading what you can do in the group…</span>
			<i class="bone" style:--bone-w="11em" aria-hidden="true"></i>
			<i class="bone" style:--bone-w="72%" aria-hidden="true"></i>
		</div>
		<div class="tiles waiting-tiles" aria-hidden="true">
			{#each [0, 1, 2, 3] as i (i)}
				<i class="bone" data-shape="block" style:--bone-h="68px"></i>
			{/each}
		</div>
		<div class="card waiting" aria-hidden="true">
			<i class="bone" style:--bone-w="9em"></i>
			<i class="bone" style:--bone-w="84%"></i>
			<i class="bone" data-shape="block" style:--bone-h="36px"></i>
		</div>
	{:else if account.status !== 'in'}
		<SignIn line="This room is for the group’s admins and moderators. Sign in to come in." />
	{:else if !moderation.moderates}
		<section class="card box">
			<h2>Not for your roles</h2>
			<p>
				The back room is for the group’s admins and moderators, and your roles in the group don’t
				include it. If something in the rooms is wrong, open its menu (the three dots beside it) and
				report it, and they’ll see it here. On the whiteboard, press it with the Move tool first.
			</p>
			<p class="small"><a href={resolve('/group')}>The group</a></p>
		</section>
	{:else}
		{#if asGroup}
			<section class="card acting" aria-label="Acting as the group">
				<i class="lamp" aria-hidden="true"></i>
				<p class="acting-words">
					<strong>Acting as {groupName}</strong>
					<span class="small muted">
						<span class="wide-only">What you do here is done as the group, and its</span>
						<span class="phone-only">Its</span>
						host keeps a record that it was you.
					</span>
				</p>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-label="Stop acting as the group"
					disabled={account.busy}
					onclick={() => account.signOutOfGroup()}
				>
					Stop
				</button>
			</section>
		{:else}
			<section class="card box" aria-labelledby="as-title">
				<h2 id="as-title">Sign in as the group</h2>
				<p>
					Reading reports, showing something again, unpinning and putting someone out are done as
					{groupName}. Sign in as it at {host}: you prove it’s you with your own account there, and
					the host lets you do what your roles allow and nothing more. You stay signed in as
					yourself in the rooms.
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
			</section>
		{/if}
		{#if account.error}
			<p class="error" role="alert">{account.error}</p>
		{/if}

		<!-- On a phone these go to the dock, in reach from anywhere down a list. -->
		<DockTools label="Back room">
			<div class="tiles switch" role="group" aria-label="Show" {@attach thumb}>
				{#each parts as part (part.id)}
					{const n = $derived(counts[part.id])}
					<button
						class="btn tile"
						type="button"
						aria-pressed={part.id === open}
						onclick={() => show(part.id)}
					>
						<span class="name">{part.name}</span>
						<span class="n">
							{#if n === undefined}
								<i class="bone" style:--bone-w="1.1em"></i>
							{:else if n === null}
								<Lock size={13} />
								<span class="sr-only">
									{part.id === 'reports' ? ', for the group to read' : ', not read'}
								</span>
							{:else}
								{n}
							{/if}
						</span>
					</button>
				{/each}
			</div>
		</DockTools>

		<div class="showing" bind:this={showing}>
			{#if open === 'reports'}
				<Queue />
			{:else if open === 'hidden'}
				<section class="part" aria-labelledby="hidden-title">
					<div class="head">
						<h2 id="hidden-title">Hidden in the rooms</h2>
					</div>
					{#if !roomsOpen}
						<p class="card box">The rooms aren’t open yet.</p>
					{:else if hidden.length === 0}
						<p class="card box">
							Nothing is hidden. Hide something from its “…” menu, or from a report of it.
						</p>
					{:else}
						<ul class="card list">
							{#each hidden as { item, gist } (item.uri)}
								<Labelled uri={item.uri} {gist} when="Hidden {timeAgo(item.at, clock.now)}">
									{#if powers.hide && asGroup}
										<button
											class="btn"
											data-size="small"
											type="button"
											disabled={moderation.busy}
											onclick={() => moderation.unhide(item)}
										>
											Show again
										</button>
									{/if}
								</Labelled>
							{/each}
						</ul>
					{/if}
					<p class="small muted">
						{#if !powers.hide}
							Your roles don’t let you hide things in the rooms. An admin can give your role that in
							the group’s console.
						{:else if !asGroup && hidden.length}
							Sign in as the group to show something again.
						{/if}
						{#if powers.read}
							What is hidden on redth.at, in Photos or on the Rainshare board isn’t listed here. It
							is among the reports, with its own Show again.
						{/if}
					</p>
				</section>
			{:else if open === 'pinned'}
				<section class="part" aria-labelledby="pinned-title">
					<div class="head">
						<h2 id="pinned-title">Pinned in the rooms</h2>
					</div>
					{#if !roomsOpen}
						<p class="card box">The rooms aren’t open yet.</p>
					{:else if pinned.length === 0}
						<p class="card box">
							Nothing is pinned. Pin a line in the chat, a thread, a reply to a thread, or a poll
							from its “…” menu.
						</p>
					{:else}
						<ul class="card list">
							{#each pinned as { pin, gist } (pin.uri)}
								<Labelled
									uri={pin.uri}
									{gist}
									link
									when="Pinned {timeAgo(pin.at, clock.now)}, {pinnedUntil(pin.until, clock.now)}"
								>
									{#if moderation.canPin && asGroup}
										<button
											class="btn"
											data-size="small"
											type="button"
											disabled={moderation.busy}
											onclick={() => moderation.unpin(pin.uri)}
										>
											Unpin
										</button>
									{/if}
								</Labelled>
							{/each}
						</ul>
					{/if}
					{#if !moderation.canPin}
						<p class="small muted">
							Your roles don’t let you pin things in the rooms. Pinning goes with hiding: an admin
							can give your role that in the group’s console.
						</p>
					{:else if !asGroup && pinned.length}
						<p class="small muted">Sign in as the group to unpin something.</p>
					{/if}
				</section>
			{:else if open === 'members'}
				<MemberList />
			{/if}
		</div>

		<p class="small muted foot">
			Roles, rules, invitations and the group’s profile are run in the group’s console at
			<a href={GROUP_URL}>{console_}</a>. It has its own moderation tools too.
		</p>
	{/if}
</div>

<style>
	/* One column that is never wider than the window, whatever is in it. */
	.page {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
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

	h2 {
		font-size: 1.15rem;
	}

	.box,
	.waiting {
		display: grid;
		gap: 12px;
		padding: 18px 20px;
	}

	p.box {
		padding: 14px 18px;
		color: var(--text-secondary);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.error {
		color: var(--danger);
	}

	/*
	 * ─── Acting as the group ───
	 * One line while it is so: a lamp that is lit, the words, and the way to stop.
	 */
	.acting {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 12px 14px 12px 18px;
	}

	.lamp {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.acting-words {
		display: grid;
		gap: 1px;
		min-width: 0;
		line-height: 1.35;
	}

	/* The line under it says less on a phone, where it would run to three. */
	.phone-only {
		display: none;
	}

	/*
	 * ─── The parts ───
	 * A tile to a part, as wide as each other: its count, large, over its
	 * name. They are a switch, so the pressed look slides to the part that is
	 * open (src/motion.css).
	 */
	.tiles {
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		gap: 6px;
	}

	.tile {
		flex-direction: column-reverse;
		gap: 6px;
		align-items: flex-start;
		min-width: 0;
		min-height: 68px;
		padding: 10px 14px;
	}

	.n {
		display: flex;
		align-items: center;
		min-height: 1.6rem;
		font-family: var(--font-display);
		font-variation-settings: var(--display-axes);
		font-size: 1.6rem;
		font-weight: var(--display-weight);
		line-height: 1;
		letter-spacing: var(--display-tracking);
		font-variant-numeric: tabular-nums;
	}

	.name {
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	.tile[aria-pressed='true'] .name {
		color: inherit;
	}

	/* ─── The part that is open ─── */

	.showing,
	.part {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}

	/* A part brought to its start stops clear of the tools, and of the top of a phone. */
	.showing {
		scroll-margin-top: 12px;
	}

	.head {
		display: flex;
		align-items: center;
		min-height: 40px;
	}

	.list {
		padding: 16px 18px;
	}

	.foot {
		padding-top: 8px;
	}

	/*
	 * A phone: the tiles are on the dock, a strip 52px tall, so each is its
	 * name with its count over it, small.
	 */
	@media (max-width: 760px) {
		.page {
			gap: 16px;
			padding-top: calc(28px + var(--inset-top));
		}

		.lede {
			font-size: 1rem;
		}

		.box,
		.waiting {
			padding: 16px;
		}

		.acting {
			padding: 10px 10px 10px 14px;
		}

		.wide-only {
			display: none;
		}

		.phone-only {
			display: inline;
		}

		.tiles {
			flex: 1;
			gap: 4px;
		}

		/* The tiles wait on the dock, not on the page. */
		.waiting-tiles {
			display: none;
		}

		.tile {
			gap: 3px;
			align-items: center;
			min-height: 40px;
			padding: 0 2px;
		}

		.n {
			min-height: 0;
			font-family: var(--font-mono);
			font-variation-settings: var(--mono-axes);
			font-size: calc(0.86rem * var(--mono-scale));
			font-weight: 700;
			letter-spacing: var(--mono-tracking);
			word-spacing: var(--mono-word);
		}

		.name {
			font-size: 0.76rem;
			color: var(--text-secondary);
		}

		.tile[aria-pressed='true'] .name {
			color: inherit;
		}

		.list {
			padding: 14px;
		}
	}
</style>
