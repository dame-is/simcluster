<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkPortrait.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A community's portrait, under its row in the side panel once it is
  picked: how active it is, how much of its talk stays inside it, its
  topics and tone, the outside accounts and apps it favours, and what else
  sets it apart, each against what it is compared with
  (networkPortraits.ts). The figures come from a second static file beside
  the graph, fetched the first time a community is picked.
-->
<script lang="ts" module>
	import type { PortraitFigure } from '#lib/map/networkPortraits.ts';

	const TOPIC_NAMES: Record<string, string> = {
		ai: 'AI',
		tech: 'Software and tech',
		atproto: 'atproto and its apps',
		platform: 'Social platforms',
		politics: 'Politics and news',
		science: 'Science',
		games: 'Games',
		arts: 'Arts',
		media: 'Books, film, culture',
		life: 'Daily life',
		chat: 'Small talk',
		other: 'Other'
	};

	type FigureRow = { key: string; name: string; mine: string; rest: string; z?: number };

	const share = (v: number) => `${Math.round(100 * v)}%`;
	const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;
</script>

<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import type { Portrait, PortraitFile } from '#lib/map/networkPortraits.ts';

	let { portrait: p, file }: { portrait: Portrait; file: PortraitFile } = $props();

	function value(f: Pick<PortraitFigure, 'unit'>, v: number): string {
		if (f.unit === 'share') return share(v);
		if (f.unit === 'days') return `${(v / 365.25).toFixed(1)} yrs`;
		if (f.unit === 'rate') return v < 10 ? v.toFixed(1) : fmt(Math.round(v));
		return fmt(Math.round(v));
	}

	const figureRows = (list: PortraitFigure[]): FigureRow[] =>
		list.map((f) => ({
			key: f.label,
			name: f.label,
			mine: value(f, f.mine),
			rest: value(f, f.rest),
			z: f.z
		}));

	const toneRows = $derived<FigureRow[]>(
		p.tone
			? [
					{
						key: 'w',
						name: 'Warmth to people',
						mine: signed(p.tone.warmth.mine),
						rest: signed(p.tone.warmth.rest),
						z: p.tone.warmth.z
					},
					{
						key: 'v',
						name: 'Mood',
						mine: signed(p.tone.valence.mine),
						rest: signed(p.tone.valence.rest),
						z: p.tone.valence.z
					}
				]
			: []
	);
	const topicRows = $derived<FigureRow[]>(
		p.topics.map((t) => ({
			key: t.topic,
			name: TOPIC_NAMES[t.topic] ?? t.topic,
			mine: share(t.mine),
			rest: share(t.rest),
			z: t.z
		}))
	);
	const followRows = $derived<FigureRow[]>(
		p.follows.map((f, i) => ({
			key: f.handle ?? `small ${i}`,
			name: f.handle ? `@${f.handle}` : `An account with ${fmt(f.followers)} followers`,
			mine: share(f.mine),
			rest: share(f.rest)
		}))
	);
	const appRows = $derived<FigureRow[]>(
		p.apps.map((a) => ({ key: a.name, name: a.name, mine: share(a.mine), rest: share(a.rest) }))
	);
</script>

<!-- Rows of one measure each: the community's figure and the comparison's. -->
{#snippet figures(caption: string, rows: FigureRow[])}
	{#if rows.length}
		<table class="nx-figs">
			<caption class="mono">{caption}</caption>
			<thead>
				<tr>
					<td></td>
					<th scope="col">{p.label}</th>
					<th scope="col">Rest</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.key)}
					<tr>
						<th scope="row">{r.name}</th>
						<td>
							{r.mine}
							<!-- ▲ or ▼ where the gap is three standard errors or more, with words for a screen reader. -->
							{#if r.z != null && Math.abs(r.z) >= 3}
								<span class="nx-figs-mark">
									<span aria-hidden="true">{r.z > 0 ? '▲' : '▼'}</span>
									<span class="sr-only">{r.z > 0 ? ' (clearly higher)' : ' (clearly lower)'}</span>
								</span>
							{/if}
						</td>
						<td>{r.rest}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
{/snippet}

<div class="nx-portrait" role="group" aria-label="Community {p.label} compared with {p.versus}">
	<p class="nx-hint">
		Community {p.label} ({fmt(p.size)} accounts) against {p.versus} ({fmt(p.versusSize)}). Figures
		are for the typical account; ▲▼ mark a clear gap.
	</p>

	{@render figures(`Over the last ${file.days} days`, figureRows(p.activity))}

	{#if p.keep.length > 0}
		<div class="nx-portrait-part">
			<h4>Kept inside {p.label}</h4>
			<ul class="nx-portrait-list">
				{#each p.keep as k (k.what)}
					<li>
						{share(k.own)} of its {k.what} go to its own accounts; the rest send it {share(
							k.fromRest
						)} of theirs.
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if p.tone}
		{@render figures('Tone, −2 to +2', toneRows)}
		<p class="nx-hint">
			From {fmt(p.tone.posts)} posts by {fmt(p.tone.accounts)} accounts, rated by a language model. Warmth
			{signed(p.tone.warmth.lo)} to {signed(p.tone.warmth.hi)} with 95% confidence.
		</p>
	{/if}

	{@render figures('Share of posts by topic', topicRows)}
	{@render figures('Following, outside the map', followRows)}
	{@render figures('Using atproto apps', appRows)}

	{#if p.words.length > 0}
		<div class="nx-portrait-part">
			<h4>Words its accounts use far more</h4>
			<p class="nx-portrait-words">{p.words.join(', ')}</p>
		</div>
	{/if}
	{#if p.domains.length > 0}
		<div class="nx-portrait-part">
			<h4>Sites they link far more</h4>
			<p class="nx-portrait-words">{p.domains.join(', ')}</p>
		</div>
	{/if}

	{@render figures('Also sets it apart', figureRows(p.standouts))}

	{#if file.notes.length > 0}
		<details class="nx-portrait-notes">
			<summary>How these were worked out</summary>
			{#each file.notes as [k, v] (k)}
				<p><strong>{k}.</strong> {v}</p>
			{/each}
		</details>
	{/if}
</div>
