<!--
  Beside the map on its live layer: how many members are active now (the
  pulse, from the cluster's database), what has been heard between accounts
  on the map since the page started listening, and the latest of it.

  The interactions come from Jetstream in this browser (live.svelte.ts);
  the pulse is one number the consumer keeps, read again every minute, and
  says so when it is stale. Blocks are never asked for, so none are here.
-->
<script lang="ts" module>
	/** A community at its broadest, as the pulse counts it: its name, how many accounts the map gives it, its colour. */
	export type LiveGroup = { name: string; size: number; color: string };
</script>

<script lang="ts">
	import type { Pulse } from '#lib/simcluster/client.ts';
	import { fmt } from '#lib/map/format.ts';
	import { DAY_KIND_WORDS } from '#lib/map/networkDays.ts';
	import {
		agoText,
		LIVE_KINDS,
		liveSentence,
		streamText,
		type LiveChoice,
		type LiveCounts,
		type LiveHeard,
		type LiveKind,
		type StreamState
	} from '#lib/map/live.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Section from '#lib/map/side/Section.svelte';

	let {
		groups,
		stream,
		pulse,
		pulseError,
		listened,
		gapped,
		counts,
		off,
		recent,
		now,
		choice,
		picked,
		nameOf,
		colorOf,
		onKind,
		onPick
	}: {
		/** The communities at their broadest, in the map's order. */
		groups: readonly LiveGroup[];
		stream: StreamState;
		pulse: Pulse | null;
		pulseError: string | null;
		/** How long the page has listened, in milliseconds. */
		listened: number;
		/** Whether it stopped listening for a while, paused or out of sight. */
		gapped: boolean;
		counts: LiveCounts;
		/** Interactions with accounts not on the map, by kind. */
		off: Record<LiveKind, number>;
		/** The latest shown, newest first. */
		recent: readonly LiveHeard[];
		now: number;
		choice: LiveChoice;
		/** The account picked, by handle, or null. */
		picked: string | null;
		/** An account's handle, from its DID. */
		nameOf: (did: string) => string;
		/** The colour of an account's dot, from its DID. */
		colorOf: (did: string) => string;
		onKind: (kind: LiveChoice) => void;
		/** Pick an account by DID, or none with null. */
		onPick: (did: string | null) => void;
	} = $props();

	const kindName = (k: LiveKind) =>
		DAY_KIND_WORDS[k].many[0].toUpperCase() + DAY_KIND_WORDS[k].many.slice(1);
	const words = $derived(
		choice === 'all' ? { one: 'interaction', many: 'interactions' } : DAY_KIND_WORDS[choice]
	);
	const heardCount = $derived(LIVE_KINDS.reduce((sum, k) => sum + counts.kinds[k], 0));
	const topKind = $derived(Math.max(1, ...LIVE_KINDS.map((k) => counts.kinds[k])));
	const offCount = $derived(LIVE_KINDS.reduce((sum, k) => sum + off[k], 0));
	const shownCount = $derived(counts.between + counts.inside);

	const streamLine = $derived(streamText(stream, listened, gapped));

	// Active members the pulse counts in no community: they joined after the map was drawn.
	const unplaced = $derived(pulse?.communities['?'] ?? 0);
	const topGroup = $derived(Math.max(1, ...groups.map((g) => g.size)));
</script>

<aside class="nx-pane" data-wrap aria-label="Live">
	<div class="nx-about">
		<h2>Live</h2>
		<p class="nx-text">
			Interactions between accounts on the map as they happen, read in this browser from Bluesky’s
			Jetstream, or from microcosm’s when that can’t be reached. Each is an arc from the account
			that made it to the account it is about, gone after a few seconds. Blocks are never shown.
		</p>
		<p class="mono nx-count" aria-live="polite">{streamLine}</p>
		{#if picked}
			<p class="nx-text">
				Only {words.many} to and from {picked}.
				<button type="button" class="btn" data-size="small" onclick={() => onPick(null)}>
					Show everyone
				</button>
			</p>
		{/if}
	</div>

	<Section title="Active now" meta={pulse ? `last ${pulse.minutes} minutes` : undefined}>
		{#if pulse}
			<p class="nx-pulse" data-stale={pulse.fresh ? undefined : ''}>
				<span class="mono nx-pulse-n">{fmt(pulse.active)}</span>
				<span>
					of {fmt(pulse.members)} members made a record in the last {pulse.minutes} minutes
				</span>
			</p>
			{#if !pulse.fresh}
				<p class="nx-hint nx-stale">
					Stale: the cluster’s database hasn’t heard from its stream for more than three minutes, so
					this count may be lower than it should be.
				</p>
			{/if}
			<ul class="nx-list">
				{#each groups as g (g.name)}
					<li>
						<CountRow
							swatch={g.color}
							label="Community {g.name}"
							count={pulse.communities[g.name] ?? 0}
							of={topGroup}
							note="of {fmt(g.size)} on the map"
						/>
					</li>
				{/each}
			</ul>
			{#if unplaced}
				<p class="nx-hint">
					{fmt(unplaced)} more active members joined after the map was drawn, so it has nowhere to put
					them.
				</p>
			{/if}
			{#if pulseError}
				<p class="nx-hint">
					This count is from {new Date(pulse.at).toLocaleTimeString('en-US', {
						hour: 'numeric',
						minute: '2-digit'
					})}: the last try to read it again failed.
				</p>
			{/if}
		{:else if pulseError}
			<p class="nx-text">{pulseError}</p>
		{:else}
			<p class="nx-text">Reading…</p>
		{/if}
	</Section>

	<Section title="Heard" meta={gapped ? 'while listening' : 'since you opened this'}>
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
						note={picked || !off[k]
							? undefined
							: `${fmt(off[k])} more with accounts not on the map`}
						pressed={choice === k}
						onclick={() => onKind(choice === k ? 'all' : k)}
					/>
				</li>
			{/each}
		</ul>
		{#if !picked && !heardCount && offCount}
			<p class="nx-hint">
				Everything heard so far was with accounts that aren’t on the map, so nothing has been drawn.
			</p>
		{/if}
	</Section>

	<Section title="Just now">
		{#if recent.length}
			<ul class="nx-list">
				{#each recent as h (h.id)}
					<li>
						<button
							type="button"
							class="nx-person"
							title="Show only {nameOf(h.actor)}"
							onclick={() => onPick(h.actor)}
						>
							<span
								class="nx-person-face nx-heard-face"
								style:background={colorOf(h.actor)}
								aria-hidden="true"
							></span>
							<span class="nx-person-names">
								<span class="nx-person-name">
									{liveSentence(h, nameOf(h.actor), nameOf(h.subject))}
								</span>
								<span class="nx-person-sub">{agoText(now - h.heard)}</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="nx-text">
				Nothing yet. The consumer counted 23,650 interactions between cluster accounts in the 24
				hours to 16:52 UTC on 20 December 2026, about one every four seconds on average.
			</p>
		{/if}
	</Section>
</aside>
