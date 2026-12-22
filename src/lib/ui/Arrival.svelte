<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import {
		arrivalFor,
		owedWelcome,
		seenKey,
		WELCOME_OWED_UNTIL,
		welcomedKey,
		worthTelling
	} from '#lib/atproto/arrival.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import type { Member } from '#lib/directory/members.ts';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import { ROOMS } from '#lib/rooms.ts';
	import { GROUP_NAME, GROUP_STANDING, INVITED_TIERS } from '#lib/site.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import BusyButton from './BusyButton.svelte';
	import { kept } from './kept.svelte.ts';
	import Logo from './Logo.svelte';
	import { still } from './motion.ts';
	import Welcome, { type Inset } from './Welcome.svelte';

	/**
	 * Where someone stands with the group, told once: as they come back from
	 * signing in, and when an invitation waits for someone already signed in.
	 * Which screen, and when, is src/lib/atproto/arrival.ts.
	 *
	 * An invitation also says what the group is not: it is the site's own,
	 * and nobody has to be in it to be part of the simcluster (GROUP_STANDING
	 * in src/lib/site.ts). The Group page says the same under the group's name.
	 *
	 * Someone who has just joined is not told in a box. The box opens out to
	 * fill the window, their badge is handed to them there, and they are
	 * asked in (src/lib/ui/Welcome.svelte). That happens wherever they joined
	 * from: this screen, a locked room, the Group page.
	 *
	 * Someone who joined before there was a welcome has it the next time they
	 * are here, once in each browser, until WELCOME_OWED_UNTIL.
	 *
	 * Once the welcome is over, the tour opens (src/lib/tour/).
	 *
	 * The box drops in as the veil comes up, and goes back up when it is put
	 * away (`dialog.drop` in src/motion.css), saying what it said until it has
	 * gone. The welcome has its own way in and out, and is not dropped.
	 */

	const uid = $props.id();

	/** Screens put away in this browser, by seenKey, newest first. */
	const SEEN = 'simcluster:seen';

	function readSeen(): string[] {
		try {
			const raw: unknown = JSON.parse(localStorage.getItem(SEEN) ?? '[]');
			return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [];
		} catch {
			return [];
		}
	}

	function markSeen(key: string) {
		try {
			const kept = [key, ...readSeen().filter((k) => k !== key)].slice(0, 20);
			localStorage.setItem(SEEN, JSON.stringify(kept));
		} catch {
			// It will be told again next visit, which is no harm.
		}
	}

	let dialog = $state<HTMLDialogElement>();
	let showing = $state(false);
	/** The welcome, while it is the screen: asked to see them in when the dialog is asked to close. */
	let welcome = $state<Welcome>();
	/** Where the box stood as the welcome took its place, for the welcome to open out of. */
	let from = $state.raw<Inset | null>(null);
	/** Their account in the saved list the Directory reads: null when it is not there, undefined until read. */
	let listed = $state<Member | null | undefined>(undefined);
	let listedFor: string | null = null;
	/** Whether that list was read and they are not on it, which a list that did not load doesn't say. */
	let unlisted = $state(false);
	let shownKey: string | null = null;

	const now = $derived(
		arrivalFor({
			access: access(),
			standing: group.standing,
			invites: group.invites,
			policy: group.face?.joinPolicy,
			tier: listed === undefined ? undefined : (listed?.tier ?? null),
			unlisted,
			joined: group.welcome !== null
		})
	);
	const welcoming = $derived(showing && now.kind === 'joined');
	/**
	 * What the box tells, while it is up and for the moment it takes to go:
	 * put away because there was nothing left to say (they signed out, say),
	 * it would otherwise empty as it went.
	 */
	const said = kept(() => (showing && now.kind !== 'joined' ? now : null));
	const told = $derived(said.current);
	/**
	 * Whether the dialog is dressed as the welcome, kept on while it closes.
	 * Closing it ends the welcome in the same moment, and a dialog that lost
	 * the welcome's dress before the browser drew it closing would go as the
	 * box goes, an empty box rising away, rather than at once.
	 */
	const dressed = kept(() => welcoming || null);

	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);
	// Your own picture, whatever your profile asks of signed-out apps: this is you, signed in.
	const me = $derived(account.did ? profiles.get(account.did) : undefined);
	const tiers = INVITED_TIERS.join(' or ');
	/** The rooms joining opens, as a sentence names them: "chat, redth.at… and whiteboard". */
	const roomNames = ROOMS.filter((room) => room.keeps).map((room) => room.name.toLowerCase());
	const membersRooms =
		roomNames.length > 1
			? `${roomNames.slice(0, -1).join(', ')} and ${roomNames.at(-1)}`
			: roomNames[0];
	const firstInvited = $derived(
		told?.kind === 'outsider' && !!told.tier && INVITED_TIERS.includes(told.tier)
	);

	// For someone signed in who is not a member, read the saved list, to know whether they carry a label.
	$effect(() => {
		const did = account.did;
		const outsider = access().kind === 'outsider';
		untrack(() => {
			if (did !== listedFor) {
				listedFor = did;
				listed = undefined;
				unlisted = false;
			}
			if (!did || !outsider || listed !== undefined) return;
			loadDirectory().then(
				(directory) => {
					if (account.did !== did) return;
					listed = directory.members.find((m) => m.did === did) ?? null;
					unlisted = !listed;
				},
				() => {
					if (account.did === did) listed = null;
				}
			);
		});
	});

	// Open once there is something to tell; close when there is nothing left to say.
	$effect(() => {
		const arrival = now;
		const fresh = account.arrived;
		const did = account.did;
		untrack(() => {
			if (showing) {
				if (arrival.kind !== 'none') return;
				if (dialog?.open) dialog.close();
				else closed();
				return;
			}
			if (!did || arrival.kind === 'wait') return;
			const key = seenKey(arrival, did);
			if (worthTelling(arrival, fresh, key !== null && readSeen().includes(key))) {
				shownKey = key;
				showing = true;
				// Opened once its buttons are on the page, so focus goes to the first of them.
				void tick().then(() => {
					if (showing && !dialog?.open) dialog?.showModal();
				});
			}
			// A sign-in is told about once it has an answer, whether there was anything to show or not.
			account.arrived = false;
		});
	});

	// A member who has not had the welcome in this browser: find out when they joined, and whether they are owed it.
	let askedFor: string | null = null;
	$effect(() => {
		const did = account.did;
		const settled = access().kind === 'member' && !!group.standing?.confirmed;
		untrack(() => {
			if (!did || !settled || group.welcome || askedFor === did) return;
			askedFor = did;
			if (Date.now() >= Date.parse(WELCOME_OWED_UNTIL) || readSeen().includes(welcomedKey(did)))
				return;
			void group.loadConfirmedAt().then((at) => {
				if (account.did !== did || group.welcome) return;
				if (owedWelcome(at, Date.now())) group.welcome = 'late';
				// They joined since, and had it then, in whichever browser that was: it is not looked up here again.
				else markSeen(welcomedKey(did));
			});
		});
	});

	// Before the welcome takes the box's place, note where the box stands in the window.
	let was: string | null = null;
	$effect.pre(() => {
		const kind = now.kind;
		untrack(() => {
			if (kind === 'joined' && was !== 'joined') {
				const box = showing && dialog?.open ? dialog.getBoundingClientRect() : null;
				from =
					box && box.width > 0
						? {
								top: Math.max(0, box.top),
								right: Math.max(0, document.documentElement.clientWidth - box.right),
								bottom: Math.max(0, window.innerHeight - box.bottom),
								left: Math.max(0, box.left)
							}
						: null;
			}
			was = kind;
		});
	});

	function closed() {
		if (shownKey) markSeen(shownKey);
		shownKey = null;
		showing = false;
		// They have been welcomed: it is not told twice, now or on another visit in this browser.
		if (group.welcome && account.did) markSeen(welcomedKey(account.did));
		// And in they go, with the tour to show them round (src/lib/tour/).
		if (group.welcome) tour.ask();
		group.welcome = null;
		from = null;
	}

	const close = () => dialog?.close();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="arrival drop"
	bind:this={dialog}
	data-welcome={dressed.current ? '' : undefined}
	aria-labelledby="{uid}-title"
	onclose={closed}
	oncancel={(event) => {
		// Escape, from the welcome, is going in: the doors part before the screen is put away.
		if (!welcoming || !welcome || still()) return;
		event.preventDefault();
		welcome.enter();
	}}
	onclick={(event) => {
		// A press on the backdrop puts it away.
		if (event.target === dialog) close();
	}}
>
	{#if welcoming}
		<Welcome
			bind:this={welcome}
			titleId="{uid}-title"
			{groupName}
			late={group.welcome === 'late'}
			since={group.confirmedAt ?? null}
			{from}
			onenter={close}
		/>
	{:else if told}
		<div class="body" data-kind={told.kind}>
			<div class="faces" aria-hidden="true">
				{#if account.did}
					<Avatar did={account.did} name={account.name} src={me?.avatar} size={44} />
				{/if}
				<span class="tie"></span>
				<span class="mark"><Logo /></span>
			</div>

			{#if told.kind === 'invited'}
				<h2 id="{uid}-title" class="display">You’re invited</h2>
				<p>
					{told.guest
						? `${groupName} has invited you to join as a guest.`
						: `${groupName} has invited you to join.`}
				</p>
				{#if told.invite.message}<blockquote>{told.invite.message}</blockquote>{/if}
				<p class="small muted">
					Joining opens the {membersRooms} to you{told.guest ? ', and gets you a guest pass' : ''}.
					It also puts a short confirmation in your own account, saying you accepted. You can leave
					whenever you like, from the group page.
				</p>
				<p class="small muted">{GROUP_STANDING}</p>
				<div class="row">
					<BusyButton
						label="Accept and join"
						doing="Joining"
						busy={group.busy}
						data-kind="primary"
						onclick={() => group.join()}
					/>
					<button class="btn" data-kind="quiet" disabled={group.busy} onclick={close}>
						Not now
					</button>
				</div>
			{:else if told.kind === 'confirm'}
				<h2 id="{uid}-title" class="display">One more step</h2>
				<p>
					{told.guest
						? `${groupName} has asked you in as a guest`
						: `${groupName} has made you a member`}, and the rooms are open to you. Confirm it, and
					a short note goes into your own account saying you accepted. That is what puts you on the
					member list{told.guest ? ', and your guest pass is next' : ''}.
				</p>
				<div class="row">
					<BusyButton
						label="Confirm my membership"
						doing="Confirming"
						busy={group.busy}
						data-kind="primary"
						onclick={() => group.confirm()}
					/>
					<button class="btn" data-kind="quiet" disabled={group.busy} onclick={close}>Later</button>
				</div>
			{:else if told.kind === 'waiting'}
				<h2 id="{uid}-title" class="display">Your request is waiting</h2>
				<p>
					You asked to join {groupName}
					{timeAgo(Date.parse(told.since), clock.now)}. The rooms open to you once the group lets
					you in.
				</p>
				<div class="row">
					<button class="btn" data-kind="primary" onclick={close}>OK</button>
					<a class="btn" data-kind="quiet" href={resolve('/group')} onclick={close}>The group</a>
				</div>
			{:else if told.kind === 'outsider'}
				{#if told.policy === 'invite' && firstInvited}
					<h2 id="{uid}-title" class="display">Your invitation hasn’t arrived yet</h2>
					<p>
						You’re in the Directory with the {told.tier} label, and the first invitations to {groupName}
						are going to every account labelled {tiers}. Yours isn’t here yet. When it is, it will
						show up the next time you open the site.
					</p>
					<p class="small muted">
						Until then, the Feed, the Map, the Directory and Landmarks are open to everyone.
					</p>
				{:else if told.policy === 'invite'}
					<h2 id="{uid}-title" class="display">Hey, glad you’re here</h2>
					<p>
						Invites go to accounts labelled {tiers}, and the labels come from who follows whom.
						Follow people, chat with them, and you might pick one up along the way.
					</p>
					<p class="small muted">Meanwhile, the rest of the site is open to everyone.</p>
				{:else if told.policy === 'open'}
					<h2 id="{uid}-title" class="display">Come on in</h2>
					<p>Anyone can join {groupName}, and you’ll be in straight away.</p>
				{:else if told.policy === 'approval'}
					<h2 id="{uid}-title" class="display">Want to join?</h2>
					<p>
						Ask to join {groupName}, and the group will decide. You can add a note for them on the
						group page.
					</p>
				{:else}
					<h2 id="{uid}-title" class="display">Hey, glad you’re here</h2>
					<p>The group page says how {groupName} takes members.</p>
				{/if}
				<div class="row">
					{#if told.policy === 'open'}
						<BusyButton
							label="Join the group"
							doing="Joining"
							busy={group.busy}
							data-kind="primary"
							onclick={() => group.join()}
						/>
						<button class="btn" data-kind="quiet" onclick={close}>Not now</button>
					{:else if told.policy === 'approval' || !told.policy}
						<a class="btn" data-kind="primary" href={resolve('/group')} onclick={close}>
							{told.policy ? 'Ask to join' : 'The group'}
						</a>
						<button class="btn" data-kind="quiet" onclick={close}>Not now</button>
					{:else}
						<button class="btn" data-kind="primary" onclick={close}>Look around</button>
						{#if firstInvited && listed}
							<a
								class="btn"
								href={resolve('/directory/[account]', { account: listed.slug })}
								onclick={close}
							>
								See your card
							</a>
						{:else}
							<a class="btn" href="{resolve('/about')}#joining" onclick={close}> How it works </a>
						{/if}
						<button
							class="btn"
							data-kind="quiet"
							disabled={account.busy}
							onclick={() => account.signOut()}
						>
							Not you? Sign out
						</button>
					{/if}
				</div>
			{:else if told.kind === 'unknown'}
				<h2 id="{uid}-title" class="display">We couldn’t check your membership</h2>
				<p>{told.error}</p>
				<div class="row">
					<button
						class="btn"
						data-kind="primary"
						disabled={group.busy}
						onclick={() => group.loadStanding()}
					>
						Try again
					</button>
					<button class="btn" data-kind="quiet" onclick={close}>Close</button>
				</div>
			{/if}

			{#if group.error && told.kind !== 'unknown'}
				<p class="small error" role="alert">{group.error}</p>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.arrival {
		width: min(480px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.arrival::backdrop {
		background: rgb(0 0 0 / 0.5);
		backdrop-filter: blur(2px);
	}

	/*
	 * The welcome is not a box: the dialog is the whole window, and what
	 * fills it is the welcome's own paper (src/lib/ui/Welcome.svelte). The
	 * page is not dimmed behind it, because when that paper parts the page is
	 * what is seen, as it is.
	 */
	.arrival[data-welcome] {
		inset: 0;
		width: 100%;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		overflow: hidden;
		background: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		/* The welcome opens and parts on its own, and once parted it is simply gone. */
		transition: none;
	}

	/* The veil clears as the box opens out, so the page is there when the welcome parts. */
	.arrival[data-welcome]::backdrop {
		opacity: 0;
		transition: opacity var(--motion-travel) var(--ease-soft);
	}

	.body {
		display: grid;
		gap: 14px;
		padding: 22px;
	}

	/* The person, a line to the group, and the group's mark: dashed until they are in it. */
	.faces {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 2px;
	}

	.tie {
		flex: 0 0 48px;
		border-top: 2px dashed var(--border-strong);
	}

	[data-kind='outsider'] .tie,
	[data-kind='unknown'] .tie {
		opacity: 0.45;
	}

	.mark {
		display: grid;
		--logo-size: 44px;
	}

	h2 {
		font-size: clamp(1.5rem, 5vw, 1.9rem);
		line-height: 1.1;
	}

	p {
		color: var(--text-secondary);
	}

	blockquote {
		margin: 0;
		padding-left: 12px;
		color: var(--text-primary);
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}

	.error {
		color: var(--danger);
	}
</style>
