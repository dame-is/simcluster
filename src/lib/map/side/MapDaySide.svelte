<!--
  Beside the map on its day layer: how the communities interacted on one
  UTC day, from the consumer's daily roll-up (networkDays.ts). The days
  there are counts for, as a row of bars to pick from; the pairs of
  communities, largest share first; each community with itself; and the
  day's counts of each kind, which pick the kind. With a community picked
  (from the key, a list or the map) the pairs are its own, to and from it.

  Every figure is about a community. The roll-up holds nothing about one
  account, so neither does this.
-->
<script lang="ts">
	import { day as longDay, fmt } from '#lib/map/format.ts';
	import {
		arrowMinimum,
		choiceTotal,
		dayCount,
		DAY_KIND_WORDS,
		DAY_KINDS,
		kindsText,
		shareText,
		type DayChoice,
		type DayFigures,
		type DaySummary
	} from '#lib/map/networkDays.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import PaneBones from '#lib/map/side/PaneBones.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { sameSpot, type BlocksSideProps, type Spot } from '#lib/map/side/shared.ts';
	import { fades, wheelSideways } from '#lib/ui/fades.ts';

	type Props = Pick<
		BlocksSideProps,
		'sample' | 'view' | 'colorBy' | 'clusterColor' | 'level' | 'spot' | 'onSpot'
	> & {
		/** The days there are counts for, oldest first, once read. */
		days: readonly DaySummary[] | null;
		shown: DaySummary | null;
		/** The day's figures for the kind chosen, once read. */
		figures: DayFigures | null;
		choice: DayChoice;
		error: string | null;
		onRetry: () => void;
		onDay: (day: string) => void;
		onKind: (kind: string) => void;
	};

	let {
		sample,
		view,
		colorBy,
		clusterColor,
		level,
		spot,
		onSpot,
		days,
		shown,
		figures,
		choice,
		error,
		onRetry,
		onDay,
		onKind
	}: Props = $props();

	const names = $derived(view.clusters);
	const swatch = (c: number) => (colorBy < 0 ? clusterColor(c) : undefined);
	const spotOf = (c: number): Spot => ({ kind: 'cluster', cluster: c, level });
	const toggle = (c: number) => onSpot(sameSpot(spot, spotOf(c)) ? null : spotOf(c));
	const picked = $derived(
		spot?.kind === 'cluster' && spot.level === level && spot.cluster < names.length
			? spot.cluster
			: null
	);

	const words = $derived(
		choice === 'all' ? { one: 'interaction', many: 'interactions' } : DAY_KIND_WORDS[choice]
	);
	const title = $derived(
		choice === 'all'
			? 'Interactions between communities'
			: `${words.many[0].toUpperCase()}${words.many.slice(1)} between communities`
	);

	/** "Monday, December 14" and "Mon 14" from YYYY-MM-DD, in UTC. */
	const weekday = (iso: string, style: 'long' | 'short') => {
		const date = new Date(`${iso}T00:00:00Z`);
		const name = date.toLocaleDateString('en-US', { weekday: style, timeZone: 'UTC' });
		return style === 'long'
			? date.toLocaleDateString('en-US', {
					weekday: 'long',
					month: 'long',
					day: 'numeric',
					timeZone: 'UTC'
				})
			: `${name} ${date.getUTCDate()}`;
	};
	const dayBars = $derived((days ?? []).map((d) => ({ d, n: choiceTotal(d.inside, choice) })));
	const topDay = $derived(Math.max(1, ...dayBars.map((bar) => bar.n)));
	// The newest day at the end of the row is in view, however many there are.
	const toEnd = (node: HTMLElement) => {
		node.scrollLeft = node.scrollWidth;
	};

	const between = $derived(
		(figures?.flows ?? []).filter(
			(f) => f.from !== f.to && (picked === null || f.from === picked || f.to === picked)
		)
	);
	const topShare = $derived(Math.max(1e-9, ...between.map((f) => f.share)));
	const inside = $derived(
		names
			.map((_, c) => ({
				c,
				flow: figures?.flows.find((f) => f.from === c && f.to === c) ?? null
			}))
			.sort((p, q) => (q.flow?.n ?? 0) - (p.flow?.n ?? 0) || p.c - q.c)
	);
	const topInside = $derived(Math.max(1, ...inside.map(({ flow }) => flow?.n ?? 0)));
	const topKind = $derived(Math.max(1, ...DAY_KINDS.map((k) => figures?.byKind[k] ?? 0)));
	const pct = (part: number, whole: number) => (whole ? shareText(part / whole) : '0%');
</script>

{#if error}
	<aside class="nx-pane" aria-live="polite">
		<p class="nx-text">{error}</p>
		<p>
			<button type="button" class="btn" data-size="small" onclick={onRetry}>Try again</button>
		</p>
	</aside>
{:else if days && !days.length}
	<aside class="nx-pane" aria-live="polite">
		<div class="nx-about">
			<h2>Interactions between communities</h2>
			<p class="nx-text">
				No whole day has been counted yet. The cluster’s database counts each UTC day once it is
				over.
			</p>
		</div>
	</aside>
{:else if !days || !shown || !figures}
	<aside class="nx-pane" aria-live="polite">
		<p class="sr-only">Reading the day’s counts…</p>
		<div aria-hidden="true"><PaneBones /></div>
	</aside>
{:else}
	<aside class="nx-pane" data-wrap aria-label="{title} in {sample.title}, {longDay(shown.day)}">
		<div class="nx-about">
			<h2>{title}</h2>
			<p class="nx-text">
				On {longDay(shown.day)}, a whole day in UTC, as the cluster’s database counted them.
				{#if choice === 'all'}
					Every kind but blocks, each given the same weight, so that likes, which outnumber the
					rest, count for no more than replies.
				{/if}
				Each arrow runs from one community to another, wider the larger its share of the day.
				{#if choice === 'blocks'}
					An arrow needs at least {arrowMinimum('blocks')} blocks in the day.
				{/if}
				Counted by community, never by account.
			</p>
			<p class="mono nx-count">
				{dayCount(choice, figures.total)} inside the cluster · {pct(figures.between, figures.total)} between
				communities
			</p>
		</div>

		<Section title="Days" meta="UTC">
			<div
				class="nx-days"
				role="group"
				aria-label="Days with counts"
				{@attach toEnd}
				{@attach fades}
				{@attach wheelSideways}
			>
				{#each dayBars as { d, n } (d.day)}
					<button
						type="button"
						class="nx-day"
						aria-pressed={d.day === shown.day}
						aria-label="{weekday(d.day, 'long')}: {dayCount(choice, n)} inside the cluster"
						title="{weekday(d.day, 'long')}: {dayCount(choice, n)} inside the cluster"
						onclick={() => onDay(d.day)}
					>
						<span class="nx-day-bar" style:--nx-day-h="{(100 * n) / topDay}%" aria-hidden="true"
						></span>
						<span class="nx-day-name" aria-hidden="true">{weekday(d.day, 'short')}</span>
					</button>
				{/each}
			</div>
		</Section>

		<Section
			title="Between communities"
			meta={picked === null ? 'largest share first' : `to and from ${names[picked]}`}
		>
			{#if between.length}
				<ul class="nx-list">
					{#each between as f (`${f.from}:${f.to}`)}
						<li>
							<CountRow
								swatch={swatch(f.from)}
								label="{names[f.from]} → {names[f.to]}"
								count={f.n}
								value={fmt(f.n)}
								of={1}
								fill={f.share / topShare}
								note="{shareText(f.share)} of the day{choice === 'all'
									? `, each kind counted the same · ${kindsText(f.kinds)}`
									: ''}{choice === 'blocks' && f.n < arrowMinimum('blocks')
									? ' · too few for an arrow'
									: ''}"
								pressed={picked === f.from}
								onclick={() => toggle(f.from)}
							/>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="nx-text">No {words.many} between communities that day.</p>
			{/if}
		</Section>

		<Section title="Inside each community">
			<ul class="nx-list">
				{#each inside as { c, flow } (c)}
					<li>
						<CountRow
							swatch={swatch(c)}
							label="Community {names[c]}"
							count={flow?.n ?? 0}
							of={topInside}
							note="To other communities {fmt(figures.given[c])} · from them {fmt(figures.got[c])}"
							pressed={picked === c}
							onclick={() => toggle(c)}
						/>
					</li>
				{/each}
			</ul>
			{#if figures.unplaced > 0}
				<p class="nx-hint">
					{dayCount(choice, figures.unplaced)} involved members who joined after the map was drawn, so
					it has nowhere to put them.
				</p>
			{/if}
		</Section>

		<Section title="Each kind" meta="that day, inside the cluster">
			<ul class="nx-list">
				{#each DAY_KINDS as k (k)}
					<li>
						<CountRow
							label={DAY_KIND_WORDS[k].many[0].toUpperCase() + DAY_KIND_WORDS[k].many.slice(1)}
							count={figures.byKind[k]}
							of={topKind}
							note="{fmt(shown.outside[k])} more with accounts outside the cluster"
							pressed={choice === k}
							onclick={() => onKind(choice === k ? 'all' : k)}
						/>
					</li>
				{/each}
			</ul>
		</Section>

		<p class="nx-hint">
			Counts come from the database the cluster’s consumer keeps (see About this map). The first
			days were read back from each account’s repo when it started, so they hold only posts,
			reposts, likes, follows and blocks still there then: anything undone since, such as an
			unfollow, is missing from them.
		</p>
	</aside>
{/if}
