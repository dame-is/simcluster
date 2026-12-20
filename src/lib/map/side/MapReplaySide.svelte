<!--
  Beside the map on the replay: the moment the playhead is at, how many
  members were active then (from the activity line), the hour around it
  counted by kind, and the latest interactions before the playhead.

  The interactions are read from `flows` an hour at a time (stored.ts), the
  kinds the replay shows only: never blocks.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import { DAY_KIND_WORDS } from '#lib/map/networkDays.ts';
	import {
		LIVE_KINDS,
		liveSentence,
		type LiveChoice,
		type LiveCounts,
		type LiveKind
	} from '#lib/map/live.ts';
	import {
		clockText,
		momentText,
		WINDOW_MS,
		type Outage,
		type Played,
		type Sample
	} from '#lib/map/replay.ts';
	import type { Hour } from '#lib/map/replay.svelte.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Section from '#lib/map/side/Section.svelte';

	let {
		at,
		sample,
		lineStart,
		lineError,
		outage,
		hourStart,
		hour,
		counts,
		recent,
		choice,
		picked,
		nameOf,
		colorOf,
		onKind,
		onPick,
		onRetry
	}: {
		/** The playhead. */
		at: number;
		/** The activity sample for that moment, if there is one. */
		sample: Sample | null;
		/** When the activity line starts, once it is read. */
		lineStart: number | null;
		lineError: string | null;
		/** The outage the moment falls in, if any. */
		outage: Outage | null;
		/** The hour the playhead is in, and how it stands. */
		hourStart: number;
		hour: Hour | undefined;
		/** That hour counted, for the kind and account shown. */
		counts: LiveCounts;
		/** The latest before the playhead, newest first. */
		recent: readonly Played[];
		choice: LiveChoice;
		/** The account picked, by handle, or null. */
		picked: string | null;
		nameOf: (did: string) => string;
		colorOf: (did: string) => string;
		onKind: (kind: LiveChoice) => void;
		onPick: (did: string | null) => void;
		onRetry: () => void;
	} = $props();

	const kindName = (k: LiveKind) =>
		DAY_KIND_WORDS[k].many[0].toUpperCase() + DAY_KIND_WORDS[k].many.slice(1);
	const words = $derived(
		choice === 'all' ? { one: 'interaction', many: 'interactions' } : DAY_KIND_WORDS[choice]
	);
	const topKind = $derived(Math.max(1, ...LIVE_KINDS.map((k) => counts.kinds[k])));
	const shownCount = $derived(counts.between + counts.inside);
	const off = $derived(hour?.state === 'ready' ? hour.off : null);
</script>

<aside class="nx-pane" data-wrap aria-label="Replay">
	<div class="nx-about">
		<h2>Replay</h2>
		<p class="nx-text">
			The past week of interactions between accounts on the map, read from the cluster’s database an
			hour at a time and played back on the bar under the map. Each is an arc from the account that
			made it to the account it is about. Blocks are never shown.
		</p>
		{#if picked}
			<p class="nx-text">
				Only {words.many} to and from {picked}.
				<button type="button" class="btn" data-size="small" onclick={() => onPick(null)}>
					Show everyone
				</button>
			</p>
		{/if}
	</div>

	<Section title="At the playhead" meta="UTC">
		<p class="mono nx-count">{momentText(at)}</p>
		{#if outage}
			<p class="nx-text">
				The consumer’s stream missed this stretch ({momentText(outage.started)} to {momentText(
					outage.ended
				)}), so nothing was recorded in it.{outage.note ? ` ${outage.note}` : ''}
			</p>
		{:else if sample}
			<p class="nx-pulse">
				<span class="mono nx-pulse-n">{fmt(sample.active)}</span>
				<span>
					of {fmt(sample.members)} members had made a record in the 30 minutes to {clockText(
						sample.at
					)}
				</span>
			</p>
		{:else if lineStart !== null && at < lineStart}
			<p class="nx-text">
				The activity line starts at {momentText(lineStart)}, so there is no count of active members
				for this moment. Its interactions can still be replayed.
			</p>
		{:else if lineError}
			<p class="nx-text">{lineError}</p>
		{:else if lineStart !== null}
			<p class="nx-text">No activity sample within ten minutes of this moment.</p>
		{/if}
	</Section>

	<Section
		title="This hour"
		meta="{clockText(hourStart)} to {clockText(hourStart + WINDOW_MS)} UTC"
	>
		{#if hour?.state === 'error'}
			<p class="nx-text">{hour.message}</p>
			<p>
				<button type="button" class="btn" data-size="small" onclick={onRetry}>Try again</button>
			</p>
		{:else if hour?.state !== 'ready'}
			<p class="nx-text">Reading this hour…</p>
		{:else}
			<p class="mono nx-count">
				{fmt(shownCount)}
				{shownCount === 1 ? words.one : words.many} · {fmt(counts.between)} between communities
			</p>
			<ul class="nx-list">
				{#each LIVE_KINDS as k (k)}
					<li>
						<CountRow
							label={kindName(k)}
							count={counts.kinds[k]}
							of={topKind}
							note={picked || !off?.[k]
								? undefined
								: `${fmt(off[k])} more with accounts not on the map`}
							pressed={choice === k}
							onclick={() => onKind(choice === k ? 'all' : k)}
						/>
					</li>
				{/each}
			</ul>
		{/if}
	</Section>

	{#if hour?.state === 'ready' || recent.length}
		<Section title="Just before">
			{#if recent.length}
				<ul class="nx-list">
					{#each recent as p (p.id)}
						<li>
							<button
								type="button"
								class="nx-person"
								title="Show only {nameOf(p.actor)}"
								onclick={() => onPick(p.actor)}
							>
								<span
									class="nx-person-face nx-heard-face"
									style:background={colorOf(p.actor)}
									aria-hidden="true"
								></span>
								<span class="nx-person-names">
									<span class="nx-person-name">
										{liveSentence(p, nameOf(p.actor), nameOf(p.subject))}
									</span>
									<span class="nx-person-sub">{clockText(p.at, true)} UTC</span>
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else if hour?.state === 'ready'}
				<p class="nx-text">Nothing between accounts on the map yet in this hour.</p>
			{/if}
		</Section>
	{/if}
</aside>
