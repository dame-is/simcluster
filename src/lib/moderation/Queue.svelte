<script lang="ts">
	import { resolve } from '$app/paths';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { fold } from '#lib/ui/motion.ts';
	import Switch from '#lib/ui/Switch.svelte';
	import { sortQueue } from './backroom.ts';
	import QueueItem, { bones } from './QueueItem.svelte';

	/**
	 * The back room's reports (src/routes/backroom): the group's queue, open
	 * or resolved, each thing in it on a card of its own (./QueueItem.svelte).
	 * Only a sign-in as the group can read it, and the page reads it, so that
	 * it can say how many are waiting whichever of its parts is open.
	 *
	 * The host makes an entry for whatever the group hides or pins, reported
	 * or not. In the open list those are folded away under what members
	 * reported (`sortQueue` in ./backroom.ts), since nobody is waiting on
	 * them. The resolved list is one list, as the host gives it.
	 */

	const STATUSES = [
		{ id: 'open', name: 'Open' },
		{ id: 'resolved', name: 'Resolved' }
	] as const;

	const uid = $props.id();
	const asGroup = $derived(moderation.asGroup);
	const open = $derived(moderation.queueStatus === 'open');
	const sorted = $derived(sortQueue(moderation.queue ?? []));
	/** What is listed in the open: every resolved thing, or what members reported and is still open. */
	const listed = $derived(open ? sorted.reported : (moderation.queue ?? []));
	const unreported = $derived(open ? sorted.unreported : []);

	/** Whether what nobody reported is unfolded. */
	let showing = $state(false);
</script>

<section class="part" aria-labelledby="{uid}-title">
	<div class="head">
		<h2 id="{uid}-title">Reports</h2>
		{#if asGroup}
			<Switch
				options={STATUSES}
				value={moderation.queueStatus}
				pick={(status) => moderation.loadQueue(status)}
				label="Which reports"
			/>
		{/if}
	</div>

	{#if !asGroup}
		<p class="card empty">Only the group can read what members report. Sign in as it above.</p>
	{:else if moderation.queueError}
		<div class="card empty">
			<p class="error" role="alert">{moderation.queueError}</p>
			<div class="row">
				<button class="btn" data-size="small" type="button" onclick={() => moderation.loadQueue()}>
					Try again
				</button>
			</div>
		</div>
	{:else if moderation.queue === null}
		<ul class="queue" role="status">
			<li class="sr-only">Reading the reports…</li>
			{@render bones()}
			{@render bones()}
		</ul>
	{:else}
		{#if listed.length}
			<ol class="queue">
				{#each listed as subject (subject.subject)}
					<QueueItem {subject} />
				{/each}
			</ol>
		{:else}
			<p class="card empty">
				{open
					? 'Nothing is waiting. When a member reports something, it comes here.'
					: 'Nothing has been resolved yet.'}
			</p>
		{/if}

		{#if unreported.length}
			<div class="apart">
				<button
					class="unfold"
					type="button"
					aria-expanded={showing}
					aria-controls="{uid}-unreported"
					onclick={() => (showing = !showing)}
				>
					<span class="said">
						<strong>{unreported.length.toLocaleString()} more that nobody reported</strong>
						<span class="small muted">
							The group hid or pinned {unreported.length === 1 ? 'it' : 'them'}, which puts
							{unreported.length === 1 ? 'it' : 'them'} in the queue too. Resolving one takes it off this
							list.
						</span>
					</span>
					<svg class="caret" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path d="m4 6.25 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
					</svg>
				</button>
				{#if showing}
					<ol id="{uid}-unreported" class="queue" transition:fold>
						{#each unreported as subject (subject.subject)}
							<QueueItem {subject} />
						{/each}
					</ol>
				{/if}
			</div>
		{/if}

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
		To be told when a report comes in, by Bluesky message or on this device, tick “Reports from
		members” under <a href={resolve('/settings/notifications')}>Notifications in Settings</a>.
	</p>
</section>

<style>
	.part {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
		justify-content: space-between;
		min-height: 40px;
	}

	h2 {
		font-size: 1.15rem;
	}

	.queue {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}

	.empty {
		display: grid;
		gap: 10px;
		padding: 14px 18px;
		color: var(--text-secondary);
	}

	.error {
		color: var(--danger);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.apart {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}

	/* What nobody reported, behind a row that says how many and why they are here. */
	.unfold {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		width: 100%;
		padding: 12px 14px 12px 18px;
		text-align: left;
		background: transparent;
		border: var(--edge) dashed var(--border-medium);
		border-radius: var(--radius-card);
		cursor: pointer;
		transition: border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.unfold:hover {
			border-color: var(--border-strong);
		}
	}

	.said {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.said strong {
		font-weight: 600;
	}

	.caret {
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.unfold[aria-expanded='true'] .caret {
		rotate: 180deg;
	}

	@media (max-width: 760px) {
		.unfold {
			padding-left: 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.unfold,
		.caret {
			transition: none;
		}
	}
</style>
