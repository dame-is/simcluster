<script lang="ts">
	import { untrack } from 'svelte';
	import { gate } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import {
		aboutOf,
		eventLine,
		gistOf,
		hiddenOf,
		poolGist,
		type ModEvent,
		type Subject
	} from '#lib/atproto/moderation.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { redthat } from '#lib/redthat/redthat.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import Sketch from './Sketch.svelte';

	/**
	 * One thing in the back room's queue: what it is and says, as far as it
	 * is still there, what a moderator can do about it, and what has been
	 * done before. What is on redth.at, in Photos or on the Rainshare board is
	 * in a space of its own, which is opened here to read it, as going into
	 * its room would.
	 */
	let { subject }: { subject: Subject } = $props();

	const POOLS = { redthat, photos, rainshare };

	const uid = $props.id();
	const about = $derived(aboutOf(subject.subject));
	const pool = $derived(about.kind === 'pool' ? POOLS[about.room].space : null);

	/** Whether that space can be opened: `wait` until the rooms are, `no` where this sign-in doesn't cover it. */
	const may = $derived.by(() => {
		if (about.kind !== 'pool' || (about.room === 'photos' && account.photos === 'no')) return 'no';
		const { kind } = gate(roomById(about.room)!);
		return kind === 'open' ? 'yes' : kind === 'opening' || kind === 'checking' ? 'wait' : 'no';
	});

	$effect(() => {
		if (about.kind !== 'pool' || may !== 'yes') return;
		const { room } = about;
		const session = account.session;
		if (session) untrack(() => void POOLS[room].connect(session, true));
	});

	const valid = $derived(
		about.kind === 'room' ? (store.shared?.peek(subject.subject) ?? null) : null
	);
	const raw = $derived(pool?.peek(subject.subject) ?? null);
	const gist = $derived(
		valid
			? gistOf(valid, 280)
			: about.kind === 'pool'
				? poolGist(about, raw?.value ?? null, 280)
				: null
	);
	/** Whether it is there to be read, and so to be hidden. */
	const there = $derived(!!valid || !!raw);
	const canHide = $derived(there && moderation.canHide(subject.subject));
	/** Whether their sign-in as the group covers hiding it. If not, they make it again first. */
	const ready = $derived(moderation.readyFor(subject.subject));
	/** What to say where it can't be read: that it is on its way, that it has gone, or where to find out why. */
	const unread = $derived.by(() => {
		if (about.kind !== 'pool' || raw) return null;
		const status = pool?.status ?? (may === 'no' ? 'denied' : 'opening');
		if (status === 'opening') return 'Reading what it says…';
		return status === 'live'
			? 'It can’t be read: it may have been deleted since.'
			: `It can’t be read from here just now. Open ${roomById(about.room)!.name} to see why.`;
	});
	const hidden = $derived.by(() => {
		if (about.kind !== 'room' && about.kind !== 'pool') return null;
		// redth.at reads a label that names a record by a plain at:// address too, so such a one counts.
		const named = [subject.subject, `at://${about.repo}/${about.collection}/${about.rkey}`];
		const labels = (about.kind === 'pool' ? pool?.labels : store.shared?.labels) ?? [];
		const on = labels
			.filter((label) => named.includes(label.uri))
			.map((label) => ({ ...label, uri: subject.subject }));
		return hiddenOf(on)[0] ?? null;
	});

	let note = $state('');
	let history = $state.raw<ModEvent[] | null>(null);
	let reading = $state(false);
	let showing = $state(false);

	async function toggleHistory() {
		showing = !showing;
		if (showing && history === null && !reading) {
			reading = true;
			history = await moderation.history(subject);
			reading = false;
		}
	}

	async function setStatus(status: 'open' | 'resolved') {
		if (await moderation.setStatus(subject, status, note)) note = '';
	}

	async function addNote() {
		if (await moderation.addNote(subject, note)) {
			note = '';
			history = null;
			if (showing) {
				showing = false;
				await toggleHistory();
			}
		}
	}
</script>

<li class="item">
	<div class="head">
		<p class="what">
			{#if gist}
				{gist.what}, by <b>{nameOf(gist.by)}</b>
			{:else if about.kind === 'account'}
				An account: <b>{nameOf(about.did)}</b>
			{:else if about.kind === 'room'}
				Something by <b>{nameOf(about.repo)}</b> that the rooms no longer have
			{:else}
				Something outside the rooms
			{/if}
			{#if hidden}<span class="pill">Hidden</span>{/if}
		</p>
		<p class="small muted">
			{#if subject.reports}
				{count(subject.reports, 'report')}
			{:else}
				Nobody has reported it: it’s here because of something the group did to it
			{/if}
			· first {timeAgo(subject.created, clock.now)} · last change
			{timeAgo(subject.updated, clock.now)}
		</p>
	</div>

	{#if gist?.says}
		<blockquote>{gist.says}</blockquote>
	{:else if unread}
		<p class="small muted" role="status">{unread}</p>
	{/if}
	{#if valid?.kind === 'drawing'}
		<Sketch strokes={valid.value.strokes} />
	{/if}
	{#if about.kind === 'elsewhere'}
		<p class="small mono muted subject">{subject.subject}</p>
	{/if}
	{#if subject.tags.length}
		<p class="small">
			{#each subject.tags as tag (tag)}<span class="pill">{tag}</span>{/each}
		</p>
	{/if}

	{#if moderation.powers.resolve}
		<div>
			<label class="label sr-only" for="{uid}-note">A note for the other moderators</label>
			<textarea
				id="{uid}-note"
				class="field"
				rows="1"
				maxlength="2000"
				placeholder="Add a note (optional)"
				bind:value={note}></textarea>
		</div>
	{/if}

	<div class="row">
		{#if gist?.href}
			<a class="btn" data-kind="quiet" data-size="small" href={gist.href}>Go to it</a>
		{/if}
		{#if canHide && !ready}
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signInAsGroup()}
			>
				Sign in as the group again
			</button>
		{:else if canHide}
			{#if hidden}
				<button
					class="btn"
					data-kind="quiet"
					data-size="small"
					type="button"
					disabled={moderation.busy}
					onclick={() => moderation.unhide(hidden)}
				>
					Show again
				</button>
			{:else}
				<button
					class="btn danger"
					data-size="small"
					type="button"
					disabled={moderation.busy}
					onclick={() => moderation.hide(subject.subject, subject.cid)}
				>
					Hide for everyone
				</button>
			{/if}
		{/if}
		{#if moderation.powers.resolve}
			{#if subject.status === 'open'}
				<button
					class="btn"
					data-kind="primary"
					data-size="small"
					type="button"
					disabled={moderation.busy}
					onclick={() => setStatus('resolved')}
				>
					Resolve
				</button>
			{:else}
				<button
					class="btn"
					data-kind="quiet"
					data-size="small"
					type="button"
					disabled={moderation.busy}
					onclick={() => setStatus('open')}
				>
					Open again
				</button>
			{/if}
			{#if note.trim()}
				<button
					class="btn"
					data-kind="quiet"
					data-size="small"
					type="button"
					disabled={moderation.busy}
					onclick={addNote}
				>
					Just add the note
				</button>
			{/if}
		{/if}
		<button
			class="btn"
			data-kind="quiet"
			data-size="small"
			type="button"
			aria-expanded={showing}
			aria-controls="{uid}-history"
			onclick={toggleHistory}
		>
			{showing ? 'Hide history' : 'History'}
		</button>
	</div>

	{#if canHide && !ready && about.kind === 'pool'}
		<p class="small muted">
			You signed in as the group before the site could hide things in {roomById(about.room)!.name}.
			Sign in as it again to {hidden ? 'show this' : 'hide this'}.
		</p>
	{/if}

	{#if showing}
		<div id="{uid}-history">
			{#if reading}
				<p class="small muted" role="status">Reading what was done…</p>
			{:else if history?.length}
				<ol class="history">
					{#each history as event (event.id)}
						<li>
							<span>{eventLine(event.what)}</span>
							{#if event.what.kind === 'report' && event.what.text}
								<span class="said">“{event.what.text}”</span>
							{:else if event.what.kind === 'status' && event.what.note}
								<span class="said">“{event.what.note}”</span>
							{:else if event.what.kind === 'appeal' && event.what.note}
								<span class="said">“{event.what.note}”</span>
							{/if}
							<span class="small muted">
								{event.by ? `${nameOf(event.by)}, ` : ''}{timeAgo(event.at, clock.now)}
							</span>
						</li>
					{/each}
				</ol>
			{:else if history}
				<p class="small muted">Nothing is written down about it yet.</p>
			{:else}
				<p class="small muted">The history could not be read.</p>
			{/if}
		</div>
	{/if}
</li>

<style>
	.item {
		display: grid;
		gap: 8px;
		padding: 14px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.item:first-child {
		border-top: 0;
		padding-top: 0;
	}

	.head {
		display: grid;
		gap: 2px;
	}

	.what {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	blockquote {
		padding-left: 12px;
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.subject {
		overflow-wrap: anywhere;
	}

	textarea {
		width: 100%;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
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

	.history {
		display: grid;
		gap: 8px;
		padding-left: 12px;
		border-left: 2px solid var(--border-subtle);
	}

	.history li {
		display: grid;
		gap: 1px;
	}

	.said {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
