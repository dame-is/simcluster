<script lang="ts">
	import { onMount } from 'svelte';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { graphemes } from '#lib/bluesky/richtext.ts';
	import { announcementProblem } from '#lib/notifications/announcements.ts';
	import NoteList, { type Filter } from '#lib/notifications/NoteList.svelte';
	import type { Note } from '#lib/notifications/notes.ts';
	import { ANNOUNCEMENT_MAX, notifications } from '#lib/notifications/notifications.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import { thumb } from '#lib/ui/motion.ts';

	/**
	 * Every notification, with a way to narrow them: what is about you in the
	 * rooms, what is new around the group, and what came from Bluesky. For the
	 * site's announcers, the place to post an announcement and take one down
	 * (src/lib/notifications). While the page is open, what is on it counts as
	 * read, as it does while the bell's panel is open.
	 */

	const now = $derived(access());
	const member = $derived(now.kind === 'member');
	const signedIn = $derived(account.status === 'in');

	let filter = $state<Filter>('all');
	const FILTERS = $derived(
		[
			{ id: 'all', name: 'All', shown: true },
			{ id: 'you', name: 'About you', shown: member },
			{ id: 'group', name: 'Around the group', shown: member },
			{ id: 'bluesky', name: 'Bluesky', shown: signedIn }
		].filter((f) => f.shown) as { id: Filter; name: string }[]
	);
	// A filter that is no longer offered (signed out, say) goes back to all of them.
	$effect(() => {
		if (!FILTERS.some((f) => f.id === filter)) filter = 'all';
	});

	onMount(() => notifications.watch());

	/* ── Posting an announcement ── */

	const DAY = 86_400_000;
	const ENDS = [
		{ id: 'never', name: 'Until I take it down', ms: null },
		{ id: 'day', name: 'For a day', ms: DAY },
		{ id: 'week', name: 'For a week', ms: 7 * DAY },
		{ id: 'month', name: 'For a month', ms: 30 * DAY }
	] as const;
	type End = (typeof ENDS)[number]['id'];

	/** Where a draft waits while its announcer goes to their server to allow posting. */
	const DRAFT = 'simcluster:announcement-draft';
	type Draft = { text: string; link: string; end: End };

	function readDraft(): Draft {
		try {
			const raw = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as Partial<Draft> | null;
			return {
				text: typeof raw?.text === 'string' ? raw.text : '',
				link: typeof raw?.link === 'string' ? raw.link : '',
				end: ENDS.some((e) => e.id === raw?.end) ? (raw?.end as End) : 'week'
			};
		} catch {
			return { text: '', link: '', end: 'week' };
		}
	}

	const draft = readDraft();
	let text = $state(draft.text);
	let link = $state(draft.link);
	let end = $state<End>(draft.end);

	$effect(() => {
		const kept: Draft = { text, link, end };
		try {
			if (kept.text || kept.link) sessionStorage.setItem(DRAFT, JSON.stringify(kept));
			else sessionStorage.removeItem(DRAFT);
		} catch {
			// The draft is only kept on the page.
		}
	});

	const count = $derived(graphemes(text.trim()));
	const untilFor = (id: End, from: number) => {
		const ms = ENDS.find((e) => e.id === id)?.ms ?? null;
		return ms === null ? null : from + ms;
	};
	/** What is wrong with the draft, once there is something in it. */
	const problem = $derived(
		text.trim() || link.trim()
			? announcementProblem(text, link, untilFor(end, Date.now()), Date.now())
			: null
	);
	const mustAllow = $derived(account.announcing === 'no');

	async function post(event: SubmitEvent) {
		event.preventDefault();
		if (problem || !text.trim()) return;
		if (await notifications.announce(text, link, untilFor(end, Date.now()))) {
			text = '';
			link = '';
		}
	}

	/** Group admins who cannot announce yet: what to add to the site's list. */
	const admin = $derived(group.standing?.roles.includes('admin') ?? false);

	/* ── Taking one down ── */

	let asking = $state<string | null>(null);
	const announcementOf = (note: Note) =>
		notifications.announcements.find((a) => `announcement ${a.uri}` === note.id);
	const mine = (note: Note) => {
		const one = announcementOf(note);
		return !!one && !!account.did && one.did === account.did;
	};
	async function takeDown(note: Note) {
		const one = announcementOf(note);
		if (one && (await notifications.withdraw(one))) asking = null;
	}
</script>

<svelte:head>
	<title>Notifications · {SITE_NAME}</title>
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Yours</p>
		<h1 class="display">Notifications</h1>
		<p class="lede">
			{#if member}
				Replies to you, votes in your polls, and what’s new in the rooms, with announcements from
				the people who run the site.
			{:else if signedIn}
				Announcements from the people who run the site. Members also hear here about replies, votes
				and what’s new in the rooms.
			{:else}
				Announcements from the people who run the site. Sign in as a member to hear about replies,
				votes and what’s new in the rooms too.
			{/if}
		</p>
	</section>

	{#if notifications.announcer}
		<section class="card" aria-labelledby="announce-title">
			<h2 id="announce-title">Announce something</h2>
			<p class="small muted">
				Everyone who visits sees it at the top of their notifications, signed in or not. It is kept
				as a public record in your own account.
			</p>
			<form onsubmit={post}>
				<div>
					<div class="label-row">
						<label class="label" for="announce-text">What to say</label>
						<span
							class="small mono count"
							data-over={count > ANNOUNCEMENT_MAX || undefined}
							aria-live="polite"
						>
							{count}/{ANNOUNCEMENT_MAX}
						</span>
					</div>
					<textarea id="announce-text" class="field" rows="4" bind:value={text}></textarea>
				</div>
				<div class="pair">
					<div>
						<label class="label" for="announce-link">Link (optional)</label>
						<input
							id="announce-link"
							class="field"
							inputmode="url"
							placeholder="https:// or a page here, like /polls"
							bind:value={link}
						/>
					</div>
					<div>
						<label class="label" for="announce-end">Show it</label>
						<select id="announce-end" class="field" bind:value={end}>
							{#each ENDS as e (e.id)}
								<option value={e.id}>{e.name}</option>
							{/each}
						</select>
					</div>
				</div>
				{#if problem}
					<p class="small bad">{problem}</p>
				{/if}
				{#if notifications.error}
					<p class="small bad" role="alert">{notifications.error}</p>
				{/if}
				<div class="row">
					<BusyButton
						label={mustAllow ? `Allow at ${account.server ?? 'your server'}` : 'Post announcement'}
						doing="Posting"
						done="Posted"
						busy={notifications.busy || account.busy}
						ok={!notifications.error}
						data-kind="primary"
						type="submit"
						disabled={!text.trim() || !!problem}
					/>
				</div>
				{#if mustAllow}
					<p class="small muted">
						Your sign-in can’t post announcements yet. Your server will ask you once, and you’ll
						come back here with your words kept.
					</p>
				{/if}
			</form>
		</section>
	{:else if admin && account.did}
		<section class="card" aria-labelledby="announce-title">
			<h2 id="announce-title">Announcements</h2>
			<p class="small">
				You help run the group, but the site doesn’t list you as an announcer yet. To post
				announcements here, add your account to <code>ANNOUNCERS</code> in
				<code>src/lib/atproto/config.ts</code>:
			</p>
			<p class="did mono small">{account.did}</p>
		</section>
	{/if}

	{#if FILTERS.length > 1}
		<div class="filters switch" role="group" aria-label="Which notifications" {@attach thumb}>
			{#each FILTERS as f (f.id)}
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={filter === f.id}
					onclick={() => (filter = f.id)}
				>
					{f.name}
				</button>
			{/each}
		</div>
	{/if}

	<section class="card list" aria-label="Notifications">
		<NoteList {filter}>
			{#snippet announcement(note)}
				{#if mine(note)}
					<div class="row takedown">
						{#if asking === note.id}
							<button
								class="btn"
								data-size="small"
								type="button"
								disabled={notifications.busy}
								onclick={() => void takeDown(note)}
							>
								Take it down
							</button>
							<button
								class="btn"
								data-size="small"
								data-kind="quiet"
								type="button"
								onclick={() => (asking = null)}
							>
								Keep it
							</button>
						{:else}
							<button
								class="btn"
								data-size="small"
								data-kind="quiet"
								type="button"
								onclick={() => (asking = note.id)}
							>
								Take down
							</button>
						{/if}
					</div>
				{/if}
			{/snippet}
		</NoteList>
	</section>

	<section class="card" aria-labelledby="sources-title">
		<h2 id="sources-title">Where these come from</h2>
		<ul class="sources small">
			<li>
				<strong>Announcements</strong> are posted by the people who run the site, for everyone.
			</li>
			<li>
				<strong>The rooms</strong>: replies in your threads, comments and votes on your polls and
				those polls closing, upvotes on your Lab projects, answers to your icebreaker questions and
				the day one comes up, someone beating your best in the arcade, and your handle in the chat.
				The bell counts those. New threads, polls and Lab projects show here too, without adding to
				it. All from the last 30 days.
				{#if !member}Only members see these.{/if}
			</li>
			<li>
				<strong>Bluesky</strong>: likes, reposts, replies, quotes, mentions and follows, but only
				from people in the Directory or the group.
				{#if notifications.bluesky === 'live'}
					Read from your account every minute while the site is open.
				{:else if notifications.bluesky === 'ask'}
					Not allowed for this sign-in yet.
				{:else if notifications.bluesky === 'error'}
					{notifications.blueskyError ?? 'Bluesky did not answer just now.'} It will be tried again.
				{:else if !signedIn}
					Sign in to see these.
				{/if}
				The site only reads them, so what your Bluesky app counts as unread stays as it is.
			</li>
		</ul>
		<p class="small muted">
			{#if signedIn}
				What you’ve read is kept in your account’s private settings, so the bell agrees on every
				device you sign in on.
			{:else}
				What you’ve read is kept in this browser.
			{/if}
		</p>
	</section>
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

	.card.list {
		padding: 12px;
	}

	h2 {
		font-size: 1.15rem;
	}

	form {
		display: grid;
		gap: 12px;
	}

	.label-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.count {
		color: var(--text-tertiary);
	}

	.count[data-over] {
		color: var(--danger);
		font-weight: 700;
	}

	.bad {
		color: var(--danger);
	}

	.pair {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: 12px;
	}

	@media (max-width: 560px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.takedown {
		margin-top: 4px;
	}

	.did {
		padding: 8px 12px;
		overflow-wrap: anywhere;
		background: var(--bg-secondary);
		border-radius: var(--radius-control);
		user-select: all;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		justify-self: start;
	}

	.sources {
		display: grid;
		gap: 8px;
		margin: 0;
		padding-left: 18px;
		line-height: 1.45;
	}
</style>
