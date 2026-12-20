<script lang="ts">
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import {
		aboutOf,
		eventLine,
		gistOf,
		hiddenOf,
		type ModEvent,
		type Subject
	} from '#lib/atproto/moderation.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';

	/**
	 * One reported thing in the back room's queue: what it is and says, as
	 * far as the rooms still have it, how often it was reported, and what a
	 * moderator can do about it (hide or show it, resolve it or open it
	 * again, with a note) and what has been done before.
	 */
	let { subject }: { subject: Subject } = $props();

	const uid = $props.id();
	const about = $derived(aboutOf(subject.subject));
	const valid = $derived(
		about.kind === 'room' ? (store.shared?.peek(subject.subject) ?? null) : null
	);
	const gist = $derived(valid ? gistOf(valid, 280) : null);
	const hidden = $derived(
		about.kind === 'room'
			? (hiddenOf(store.shared?.labels ?? []).find((h) => h.uri === subject.subject) ?? null)
			: null
	);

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
			{count(subject.reports, 'report')} · first {timeAgo(subject.created, clock.now)} · last change
			{timeAgo(subject.updated, clock.now)}
		</p>
	</div>

	{#if gist?.says}
		<blockquote>{gist.says}</blockquote>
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
		{#if about.kind === 'room' && moderation.powers.hide && valid}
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
