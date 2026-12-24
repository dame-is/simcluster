<script lang="ts" module>
	export { bones };
</script>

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
	import { timeAgo } from '#lib/data/text.ts';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { redthat } from '#lib/redthat/redthat.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import { fold } from '#lib/ui/motion.ts';
	import { queueFacts } from './backroom.ts';
	import Sketch from './Sketch.svelte';
	import Whose from './Whose.svelte';

	/**
	 * One thing in the back room's queue, on a card of its own: whose it is
	 * and what it says, as far as it is still there (./Whose.svelte), a strip
	 * that says how it stands in the queue, and what a moderator can do about
	 * it. The strip unfolds what has been done before, with the reasons
	 * members gave, and a box for a note to the other moderators. What is on
	 * redth.at, in Photos or on the Rainshare board is in a space of its own,
	 * which is opened here to read it, as going into its room would.
	 *
	 * `bones` is one such card while the queue is read.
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

	/** Whose it is, where that can be told: whoever wrote it, the account reported, or whose record is gone. */
	const by = $derived(
		gist?.by ?? (about.kind === 'account' ? about.did : about.kind === 'room' ? about.repo : null)
	);
	const what = $derived(
		gist?.what ??
			(about.kind === 'account'
				? 'An account'
				: about.kind === 'room'
					? 'Something the rooms no longer have'
					: 'Something outside the rooms')
	);
	const facts = $derived(queueFacts(subject, clock.now));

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

	async function addNote(event: SubmitEvent) {
		event.preventDefault();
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

{#snippet bones()}
	<li class="item card" aria-hidden="true">
		<div class="bones-head">
			<i class="bone" data-shape="disc" style:--bone-s="32px"></i>
			<span>
				<i class="bone" style:--bone-w="9em"></i>
				<i class="bone small" style:--bone-w="13em"></i>
			</span>
		</div>
		<i class="bone" style:--bone-w="82%"></i>
		<i class="bone" data-shape="block" style:--bone-h="36px"></i>
		<i class="bone" data-shape="block" style:--bone-w="7em" style:--bone-h="32px"></i>
	</li>
{/snippet}

<li class="item card">
	<Whose {by} {what} href={gist?.href}>
		{#snippet after()}
			{#if hidden}<span class="pill">Hidden</span>{/if}
		{/snippet}
	</Whose>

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
		<p class="tags">
			<span class="sr-only">Tagged</span>
			{#each subject.tags as tag (tag)}<span class="pill">{tag}</span>{/each}
		</p>
	{/if}

	<button
		class="facts"
		type="button"
		aria-expanded={showing}
		aria-controls="{uid}-history"
		onclick={toggleHistory}
	>
		<span class="stands mono">
			{#each facts as fact, i (i)}<span>{fact}</span>{/each}
		</span>
		<span class="see">
			History
			<svg class="caret" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="m4 6.25 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
			</svg>
		</span>
	</button>

	{#if showing}
		<div id="{uid}-history" class="more" transition:fold>
			{#if reading}
				<p class="small muted" role="status">Reading what was done…</p>
			{:else if history?.length}
				<ol class="history">
					{#each history as event (event.id)}
						<li>
							<span class="did">{eventLine(event.what)}</span>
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

			{#if moderation.powers.resolve}
				<form class="note" onsubmit={addNote}>
					<label class="label" for="{uid}-note">A note for the other moderators</label>
					<textarea id="{uid}-note" class="field" rows="2" maxlength="2000" bind:value={note}
					></textarea>
					<div class="row">
						<button
							class="btn"
							data-size="small"
							type="submit"
							disabled={moderation.busy || !note.trim()}
						>
							Add the note
						</button>
						<span class="small muted">
							{subject.status === 'open' ? 'Resolving' : 'Opening it again'} sends it too.
						</span>
					</div>
				</form>
			{/if}
		</div>
	{/if}

	{#if moderation.powers.resolve || canHide}
		<div class="row">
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
						{note.trim() ? 'Resolve with the note' : 'Resolve'}
					</button>
				{:else}
					<button
						class="btn"
						data-size="small"
						type="button"
						disabled={moderation.busy}
						onclick={() => setStatus('open')}
					>
						{note.trim() ? 'Open again with the note' : 'Open again'}
					</button>
				{/if}
			{/if}
			{#if canHide && !ready}
				<button
					class="btn"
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
		</div>
	{/if}

	{#if canHide && !ready && about.kind === 'pool'}
		<p class="small muted">
			You signed in as the group before the site could hide things in {roomById(about.room)!.name}.
			Sign in as it again to {hidden ? 'show this' : 'hide this'}.
		</p>
	{/if}
</li>

<style>
	.item {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		padding: 16px 18px;
	}

	.bones-head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 10px;
		align-items: center;
	}

	blockquote {
		margin: 0;
		padding-left: 12px;
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.subject {
		overflow-wrap: anywhere;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	/*
	 * How it stands in the queue, on a strip of the paper a shade down from
	 * the card: the whole strip is the button that unfolds its history.
	 */
	.facts {
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		min-height: 36px;
		padding: 6px 8px 6px 12px;
		text-align: left;
		color: var(--text-secondary);
		background: var(--bg-secondary);
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
		transition: border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.facts:hover {
			border-color: var(--border-medium);
		}
	}

	.facts[aria-expanded='true'] {
		border-color: var(--border-medium);
	}

	/*
	 * Each fact keeps to one line and they wrap between, with a dot after all
	 * but the last, so a line that wraps never starts with one.
	 */
	.stands {
		display: flex;
		flex-wrap: wrap;
		gap: 0 6px;
		min-width: 0;
		font-size: calc(0.86rem * var(--mono-scale));
	}

	.stands span:not(:last-child)::after {
		margin-left: 6px;
		content: '·';
		color: var(--text-faint);
	}

	.stands span:first-child {
		font-weight: 600;
		color: var(--text-primary);
	}

	.see {
		display: inline-flex;
		flex: none;
		gap: 2px;
		align-items: center;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-primary);
	}

	.caret {
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.facts[aria-expanded='true'] .caret {
		rotate: 180deg;
	}

	.more {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
	}

	.history {
		display: grid;
		gap: 10px;
		padding-left: 12px;
		border-left: 2px solid var(--border-subtle);
	}

	.history li {
		display: grid;
		gap: 1px;
	}

	.did {
		font-weight: 600;
	}

	.said {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.note {
		display: grid;
		gap: 8px;
	}

	.note .label {
		margin: 0;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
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

	@media (max-width: 760px) {
		.item {
			padding: 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.facts,
		.caret {
			transition: none;
		}
	}
</style>
