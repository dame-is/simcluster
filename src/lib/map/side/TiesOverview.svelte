<!--
  One interaction layer as a whole: how much passed, how much of it between
  mutuals, who got the most and who gave to the most, the strongest ties,
  and which communities reach which. On the layer with all four kinds, how
  much each kind counts, with a slider for each.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { cap, day, fmt, pct } from '#lib/map/format.ts';
	import {
		countOf,
		describeKinds,
		EVEN_WEIGHTS,
		INTERACTION_KINDS,
		KIND_WORDS,
		kindTotals,
		kindsBetween,
		MAX_WEIGHT,
		shareBetweenLinked,
		tiesBetween,
		type InteractionKind
	} from '#lib/map/networkInteractions.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { rawCount, SHORT, tieWords, type TiesSideProps } from '#lib/map/side/shared.ts';

	/** How many pairs of communities "Between communities" lists before "Show all". */
	const BETWEEN = 12;

	let {
		sample,
		view,
		ix,
		ties,
		layer,
		gathered,
		days,
		weights,
		onWeights,
		colorBy,
		clusterColor,
		onOpen,
		onPair,
		onPreview
	}: TiesSideProps = $props();

	const uid = $props.id();
	const words = $derived(tieWords(layer));
	const many = $derived(sample.link.many);
	const handleOf = (pos: number) => sample.nodes[view.ids[pos]].handle;
	const amount = (n: number) =>
		layer === 'all' ? `${fmt(n)} ${n === 1 ? 'interaction' : 'interactions'}` : countOf(layer, n);

	const ranked = $derived.by(() => {
		const all = view.ids.map((_, pos) => pos);
		const by = (maps: Map<number, number>[]) =>
			all.filter((pos) => maps[pos].size).sort((a, b) => maps[b].size - maps[a].size || a - b);
		return { got: by(ties.in), gave: by(ties.out) };
	});
	const both = $derived(
		ties.pairs.reduce(
			(sum, p) => sum + (ties.out[p.a].has(p.b) && ties.out[p.b].has(p.a) ? 1 : 0),
			0
		)
	);
	const linkedShare = $derived(shareBetweenLinked(view, ties));
	const between = $derived(tiesBetween(view, ties));
	let allBetween = $state(false);
	const betweenShown = $derived(allBetween ? between : between.slice(0, BETWEEN));
	const topRatio = $derived(Math.max(1e-9, ...between.map((r) => r.ratio)));

	const row = (pos: number, way: 'in' | 'out') => {
		const accounts = (way === 'in' ? ties.in : ties.out)[pos].size;
		const n = rawCount(kindTotals(ix, pos, way), ties);
		return {
			pos,
			handle: handleOf(pos),
			sub: `${way === 'in' ? 'From' : 'To'} ${fmt(accounts)} ${accounts === 1 ? 'account' : 'accounts'} · ${amount(n)}`
		};
	};
	const pairText = (a: number, b: number) => {
		if (layer !== 'all') {
			const there = ix.out[layer][a].get(b) ?? 0;
			const back = ix.out[layer][b].get(a) ?? 0;
			return `${countOf(layer, there)} · ${fmt(back)} back`;
		}
		const there = kindsBetween(ix, a, b);
		const back = kindsBetween(ix, b, a);
		const sum = Object.fromEntries(
			INTERACTION_KINDS.map((k) => [k, there[k] + back[k]])
		) as typeof there;
		return `${describeKinds(sum, ties.values)}, both ways`;
	};
	// Each pair once, the one who gave more first.
	const strongest = $derived(
		ties.pairs.slice(0, SHORT).map((p) => {
			const ab = ties.out[p.a].get(p.b) ?? 0;
			const ba = ties.out[p.b].get(p.a) ?? 0;
			return ab >= ba ? { a: p.a, b: p.b } : { a: p.b, b: p.a };
		})
	);

	const unread = $derived(ix.unread.size);
	const shortened = $derived(
		[...ix.short.values()].filter((list) => list.some((s) => layer === 'all' || s.kind === layer))
			.length
	);

	/* ── The weights ── */
	const even = $derived(INTERACTION_KINDS.every((k) => weights[k] === EVEN_WEIGHTS[k]));
	// What one of each kind is worth now, counted in the cheapest kind still counted.
	const worth = $derived.by(() => {
		const on = INTERACTION_KINDS.filter((k) => ties.values[k] > 0);
		if (on.length < 2) return null;
		const unit = on.reduce((p, k) => (ties.values[k] < ties.values[p] ? k : p));
		const rest = on.filter((k) => k !== unit);
		const n = (x: number) => (x >= 10 ? fmt(Math.round(x)) : x.toFixed(1));
		return {
			unit: KIND_WORDS[unit].many,
			rest: rest.map(
				(k: InteractionKind) => `a ${KIND_WORDS[k].one} ${n(ties.values[k] / ties.values[unit])}`
			)
		};
	});
	const setWeight = (kind: InteractionKind, value: number) =>
		onWeights({ ...weights, [kind]: value });
</script>

<aside class="nx-pane" aria-label="{cap(words.many)} in {sample.title}">
	<div class="nx-about">
		<h2>{cap(words.many)} in {sample.title}</h2>
		<p class="nx-text">
			{#if layer === 'all'}
				Every reply, quote, repost and like one of these accounts gave another's posts
			{:else}
				Every {words.one} one of these accounts gave another's posts
			{/if}
			in the {days} days to {day(gathered)}. Each account sits where its {many} put it; the lines are
			now ties, heavier where more passed, and a dot is as wide as the number of accounts here that {words.did}
			it.
		</p>
		<p class="mono nx-count">
			{#if layer === 'all'}
				{INTERACTION_KINDS.map((k) => countOf(k, ix.total[k])).join(' · ')}
			{:else}
				{countOf(layer, ix.total[layer])} · {fmt(ties.pairs.length)} pairs
			{/if}
		</p>
	</div>
	<dl class="nx-facts">
		<Fact
			k="{cap(words.did)} by someone here"
			v="{fmt(ranked.got.length)} of {fmt(view.ids.length)}"
		/>
		<Fact
			k="{cap(words.did)} someone here"
			v="{fmt(ranked.gave.length)} of {fmt(view.ids.length)}"
		/>
		<Fact k="Pairs, both ways" v="{fmt(both)} of {fmt(ties.pairs.length)}" />
		{#if linkedShare !== null}
			<Fact
				k="Between {many}"
				v="{pct(100 * linkedShare)} of {layer === 'all' ? 'the weighed total' : words.many}"
			/>
		{/if}
	</dl>
	{#if unread > 0 || shortened > 0}
		<p class="nx-hint">
			{#if unread > 0}
				{fmt(unread)}
				{unread === 1 ? 'account' : 'accounts'} could not be read (the PDS did not answer), so what
				{unread === 1 ? 'it' : 'they'} gave is missing; what others gave {unread === 1
					? 'it'
					: 'them'}
				is counted.
			{/if}
			{#if shortened > 0}
				{fmt(shortened)}
				{shortened === 1 ? 'account' : 'accounts'} made more than 50,000 of one kind in the window and
				were read back only that far.
			{/if}
		</p>
	{/if}

	{#if layer === 'all'}
		{#snippet reset()}
			{#if !even}
				<button type="button" class="nx-more" onclick={() => onWeights(EVEN_WEIGHTS)}>Even</button>
			{/if}
		{/snippet}
		<Section title="How much each kind counts" tools={reset}>
			<p class="nx-hint">
				At ×1 each, every kind holds the same share of the map however common it is, so a rare kind
				counts for more each time. Slide one up to give its kind more of the map, or to 0 to leave
				it out.
			</p>
			<ul class="nx-weights">
				{#each INTERACTION_KINDS as kind (kind)}
					<li class="nx-weight">
						<label for="{uid}-{kind}">{cap(KIND_WORDS[kind].many)}</label>
						<input
							id="{uid}-{kind}"
							type="range"
							min="0"
							max={MAX_WEIGHT}
							step="0.5"
							value={weights[kind]}
							oninput={(e) => setWeight(kind, Number(e.currentTarget.value))}
						/>
						<output class="mono" for="{uid}-{kind}">
							{weights[kind] ? `×${weights[kind]}` : 'off'}
						</output>
					</li>
				{/each}
			</ul>
			{#if worth}
				<p class="nx-hint">
					Counted in {worth.unit}, one of each is now worth: {worth.rest.join(', ')}.
				</p>
			{:else if ties.count === 0}
				<p class="nx-hint">Every kind is off, so the map has no ties to draw.</p>
			{/if}
		</Section>
	{/if}

	<Section title="Most {words.did}" meta="by accounts here">
		<AccountList
			rows={ranked.got.map((pos) => row(pos, 'in'))}
			label="the most {words.did}"
			first={SHORT}
			onPick={onOpen}
			{onPreview}
		/>
	</Section>

	<Section title="{cap(words.verb)} the most accounts" meta="here">
		<AccountList
			rows={ranked.gave.map((pos) => row(pos, 'out'))}
			label="the ones who {words.verb} the most"
			first={SHORT}
			onPick={onOpen}
			{onPreview}
		/>
	</Section>

	{#if strongest.length > 0}
		<Section title="Strongest ties" meta="both ways together">
			<ul class="nx-list">
				{#each strongest as pair (`${pair.a}:${pair.b}`)}
					<li>
						<button
							type="button"
							class="nx-person"
							onclick={() => onPair(pair.a, pair.b)}
							onmouseenter={() => onPreview(pair.b)}
							onmouseleave={() => onPreview(-1)}
							onfocus={() => onPreview(pair.b)}
							onblur={() => onPreview(-1)}
						>
							<span class="nx-person-face" aria-hidden="true"><Icon name="tie" size={13} /></span>
							<span class="nx-person-names">
								<span class="nx-person-name">{handleOf(pair.a)} and {handleOf(pair.b)}</span>
								<span class="nx-person-sub">{pairText(pair.a, pair.b)}</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if view.clusters.length > 1}
		<Section title="Between communities" meta="densest first">
			<p class="nx-hint">
				How much passes from one community's accounts to another's, for the number of pairs between
				them: 2× is twice what an average pair on the map exchanges.
			</p>
			<ul class="nx-list">
				{#each betweenShown as r (`${r.from}:${r.to}`)}
					<li>
						<CountRow
							swatch={colorBy < 0 ? clusterColor(r.from) : undefined}
							label={r.from === r.to
								? `Inside ${view.clusters[r.from]}`
								: `${view.clusters[r.from]} to ${view.clusters[r.to]}`}
							count={r.w}
							value="{r.ratio.toFixed(1)}×"
							of={1}
							fill={r.ratio / topRatio}
							note="{pct(100 * r.share)} of what {view.clusters[r.from]} gives{layer === 'all'
								? ''
								: ` · ${countOf(layer, Math.round(r.w))}`}"
						/>
					</li>
				{/each}
			</ul>
			{#if between.length > BETWEEN}
				<button type="button" class="nx-more" onclick={() => (allBetween = !allBetween)}>
					{allBetween ? 'Show fewer' : `Show all ${fmt(between.length)}`}
				</button>
			{/if}
		</Section>
	{/if}
</aside>
