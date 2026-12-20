<!--
  Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  src/components/explore/network/NetworkView.tsx and NetworkExplorer.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The Map room's explorer: the map, the tools over it and the details
  beside it. One instance fills the room, and the same one takes the whole
  window while the address ends in `#graph` (`full`).

  What is being looked at comes from the address (`viewId`, `layer`,
  `split`, `account`, `other`) and goes back to it (`onQuery`); how it is
  drawn is `prefs`. With `split` the file's communities give way to finer
  ones found inside them (networkCommunities.ts), and everything that names
  a community (the key, the ground, the colours, the panel) names those.
  On the blocks layer (a file that has them, and `layer` asking for them)
  the map is about communities alone: the accounts sit where they were,
  with no names and no lines of their own, and arrows run between
  communities that block each other more often than the map does overall.
  A click picks a community, never an account, and the panel counts blocks
  by community (networkBlocks.ts). It goes no finer than the file has
  figures for. The interaction layers (replies, quotes, reposts, likes,
  and all four weighed together) do the same with ties, read from a file
  of their own the first time one of them is asked for
  (networkInteractions.ts).

  What is only passing (the search, what the key narrows the map to, the
  zoom, the sheets on a phone) lives here.

  On a phone the tools are not in the header: they go to the strip on the
  site's dock, by the thumb (DockTools.svelte), or to a bar of the map's own
  at the foot while it has the whole window. Find opens the search under
  the header, where the keyboard leaves it in view; Options brings the menus
  and switches up from the dock.

  Escape undoes one thing at a time (a sheet, the account
  compared with, the account picked, what the key narrowed the map to) and
  closes the full screen once there is nothing left to undo.
-->
<script lang="ts" module>
	import type { LinksMode } from '#lib/map/MapCanvas.svelte';
	import { ancestorOf, MAX_SPLIT, type CommunityLevel } from '#lib/map/networkCommunities.ts';
	import type { GraphFacetValue } from '#lib/map/networkGraph.ts';
	import { EVEN_WEIGHTS, type KindWeights, type TieLines } from '#lib/map/networkInteractions.ts';

	/** How the map is drawn. Kept by the room, so it outlives a change of view. */
	export type GraphPrefs = {
		/** The facet the dots are coloured by, or -1 for their community. */
		colorBy: number;
		links: LinksMode;
		/** Which ties an interaction layer draws, and how much each kind counts on the one with all four. */
		ties: TieLines;
		weights: KindWeights;
		territories: boolean;
		names: boolean;
	};

	export const DEFAULT_PREFS: GraphPrefs = {
		colorBy: -1,
		links: 'near',
		ties: 'strong',
		weights: EVEN_WEIGHTS,
		territories: true,
		names: true
	};

	/**
	 * The colours of a facet's values, from the palette's inks
	 * (src/palettes.css), passed through as variables so they follow it:
	 * one each for up to four values, and the quiet grey for the value a
	 * facet marks as its background.
	 */
	const PALETTE = ['var(--data-1)', 'var(--data-2)', 'var(--data-3)', 'var(--data-4)'];
	const MUTED = 'var(--data-muted)';
	const colorOfValue = (values: readonly GraphFacetValue[], value: number) =>
		values[value].muted
			? MUTED
			: PALETTE[values.slice(0, value).filter((v) => !v.muted).length % PALETTE.length];
	const colorOfCluster = (c: number) => PALETTE[c % PALETTE.length];

	/**
	 * Each community's colour on a level (`at`) of a stack of finer ones: the
	 * colour of the file's community it sits in, darker or lighter for each of
	 * its parts, so A's parts read as one family on the map. The parts are
	 * shaded out of order (0, 2, 4…, then 1, 3, 5…), so two listed side by side,
	 * often neighbours on the map too, are not two near-identical shades.
	 */
	function groupColors(levels: readonly CommunityLevel[], at: number): string[] {
		const top = levels[at].clusters.map((_, c) => ancestorOf(levels, at, c, 0));
		const count = new Map<number, number>();
		const rank = top.map((t) => {
			const r = count.get(t) ?? 0;
			count.set(t, r + 1);
			return r;
		});
		return top.map((t, c) => {
			const base = colorOfCluster(t);
			const k = count.get(t)!;
			if (k < 2) return base;
			const i = rank[c];
			const step = i % 2 ? Math.ceil(k / 2) + (i - 1) / 2 : i / 2;
			const shade = (2 * step) / (k - 1) - 1;
			if (shade < 0) return `color-mix(in oklab, ${base}, black ${Math.round(-shade * 35)}%)`;
			return shade > 0 ? `color-mix(in oklab, ${base}, white ${Math.round(shade * 45)}%)` : base;
		});
	}

	/** How many times the address asks for the communities to be split: 0 (the file's own) to MAX_SPLIT. */
	const splitLevel = (split: string) =>
		Math.max(0, Math.min(MAX_SPLIT, Math.floor(Number(split)) || 0));
	const SPLITS = ['broad', 'finer', 'finest'];
	/** Every dot's radius on the blocks layer, at 1× zoom. */
	const BLOCK_DOT = 2.8;

	const isEditable = (t: EventTarget | null) =>
		t instanceof Element &&
		!!t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
	const FOCUSABLE =
		'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
</script>

<script lang="ts">
	import { flushSync, untrack } from 'svelte';
	import FindBox from '#lib/map/FindBox.svelte';
	import Icon, { type IconName } from '#lib/map/Icon.svelte';
	import MapAbout from '#lib/map/MapAbout.svelte';
	import MapCanvas, { type MapTip, type ZoomState } from '#lib/map/MapCanvas.svelte';
	import { day, fmt } from '#lib/map/format.ts';
	import { communityLevels } from '#lib/map/networkCommunities.ts';
	import {
		alignInteractions,
		countOf,
		INTERACTION_KINDS,
		KIND_LAYERS,
		kindTotals,
		kindValues,
		ALL_LAYER,
		tieLayerOf,
		tiesView,
		viewInteractions,
		weighTies,
		type InteractionFile
	} from '#lib/map/networkInteractions.ts';
	import {
		blockDepth,
		blockFlow,
		blockLevelFor,
		blocksOfView,
		flowsDrawn,
		groupBlocks,
		ratioText
	} from '#lib/map/networkBlocks.ts';
	import {
		areLinked,
		buildView,
		clusterCentres,
		facetCounts,
		findNode,
		pathBetween,
		searchNodes,
		sharedLinks,
		type GraphSample,
		type GraphView
	} from '#lib/map/networkGraph.ts';
	import { insetOf, openerOf, type GraphQuery } from '#lib/map/open.ts';
	import MapBlocksSide from '#lib/map/side/MapBlocksSide.svelte';
	import MapSide from '#lib/map/side/MapSide.svelte';
	import MapTiesSide from '#lib/map/side/MapTiesSide.svelte';
	import PaneBones from '#lib/map/side/PaneBones.svelte';
	import { rawCount, sameSpot, tieText, tieWords, type Spot } from '#lib/map/side/shared.ts';
	import { hasInteractions, loadInteractions } from '#lib/map/sample.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { panels } from '#lib/ui/panel.svelte.ts';
	import './map.css';

	type Props = {
		sample: GraphSample;
		viewId: string;
		/** `blocks` for the blocks layer, `replies`, `quotes`, `reposts`, `likes` or `interactions` for the interaction layers; anything else is the links. */
		layer?: string;
		/** How many times the communities are split again: '' for the file's own, '1' or '2'. */
		split?: string;
		account: string;
		other: string;
		prefs: GraphPrefs;
		onPrefs: (next: GraphPrefs) => void;
		/** Whether the map has the whole window. */
		full: boolean;
		onQuery: (next: Partial<GraphQuery>) => void;
		onFull: () => void;
		onClose: () => void;
	};

	let {
		sample,
		viewId,
		layer = '',
		split = '',
		account,
		other: otherName,
		prefs,
		onPrefs,
		full,
		onQuery,
		onFull,
		onClose
	}: Props = $props();

	const uid = $props.id();
	const titleId = `${uid}-title`;
	const barId = `${uid}-tools`;
	const optsId = `${uid}-options`;
	const sideId = `${uid}-side`;
	// In a wide window the panel beside the map can be put away.
	const side = panels.map;

	const base = $derived(buildView(sample, viewId));
	// The blocks layer: the file's figures for this view, which go only as fine as its groups are large.
	const blockView = $derived(blocksOfView(sample.blocks, base.id));
	const blocksAsked = $derived(layer === 'blocks' && blockDepth(blockView) >= 0);
	const level = $derived(
		blocksAsked ? Math.min(splitLevel(split), blockDepth(blockView)) : splitLevel(split)
	);
	const levels = $derived(communityLevels(base, level));
	// The view with the communities asked for: the file's, or finer ones inside them.
	const view = $derived<GraphView>(
		level ? { ...base, cluster: levels[level].cluster, clusters: levels[level].clusters } : base
	);
	const levelColors = $derived(levels.map((_, at) => groupColors(levels, at)));
	const colorOfGroup = (c: number, at = level) => levelColors[at][c];
	// Each community's community in the file, where the map shows finer ones.
	const tops = $derived(
		level ? levels[level].clusters.map((_, c) => ancestorOf(levels, level, c, 0)) : undefined
	);
	// The communities' figures at the level shown, where the map's own split finds the groups they count.
	const onBlocks = $derived(blocksAsked ? blockLevelFor(blockView, levels, level) : null);

	// The interaction layers, read the first time one is asked for.
	const offersTies = $derived(hasInteractions(sample.id));
	const tieLayer = $derived(offersTies ? tieLayerOf(layer) : null);
	let tieFile = $state.raw<{ id: string; file: InteractionFile } | null>(null);
	let tieError = $state<string | null>(null);
	let tieTry = $state(0);
	$effect(() => {
		const id = sample.id;
		const asked = tieLayer !== null;
		void tieTry;
		if (!asked || tieFile?.id === id) return;
		tieError = null;
		loadInteractions(id).then(
			(file) => (tieFile = { id, file }),
			(e) => (tieError = e instanceof Error ? e.message : 'The interactions didn’t load.')
		);
	});
	const tieData = $derived(
		tieFile?.id === sample.id ? alignInteractions(sample, tieFile.file) : null
	);
	const ix = $derived(tieData ? viewInteractions(tieData, base) : null);
	const onTies = $derived(
		tieLayer && ix ? weighTies(ix, tieLayer, kindValues(ix, tieLayer, prefs.weights)) : null
	);
	const tieName = $derived(tieLayer ? tieWords(tieLayer) : null);

	// What the map draws: the links' view, the same one with ties for links, or on the blocks
	// layer with every dot one size, so no account stands out from its community.
	const drawn = $derived(
		onTies
			? tiesView(view, onTies)
			: blocksAsked
				? { ...view, r: view.r.map(() => BLOCK_DOT) }
				: view
	);
	// The blocks layer picks communities, not accounts: one picked elsewhere waits for the way back.
	const selected = $derived(blocksAsked ? -1 : findNode(sample, view, account));
	const found = $derived(selected >= 0 ? findNode(sample, view, otherName) : -1);
	const other = $derived(found === selected ? -1 : found);

	let root = $state<HTMLDivElement>();
	let canvas = $state<ReturnType<typeof MapCanvas>>();
	let zoom = $state.raw<ZoomState>({ atMin: false, atMax: false });
	let query = $state('');
	/** On a phone: which sheet is up. The search drops from the header; the options come up from the dock. */
	let sheet = $state<'' | 'find' | 'options'>('');
	let about = $state(false);
	const openOn = untrack(() => selected);

	// The key and the lists name positions in one view; another view starts clean.
	let spotAt = $state.raw<{ base: GraphView; spot: Spot } | null>(null);
	let previewAt = $state.raw<{ base: GraphView | null; pos: number }>({ base: null, pos: -1 });
	const spot = $derived(spotAt && spotAt.base === base ? spotAt.spot : null);
	const setSpot = (next: Spot | null) => {
		spotAt = next ? { base, spot: next } : null;
	};
	const preview = $derived(previewAt.base === base ? previewAt.pos : -1);
	const setPreview = (pos: number) => {
		previewAt = { base, pos };
	};
	// A community picked on a finer level is gone once the map is less finely split;
	// one picked on a coarser level stays, now shown in its parts.
	const liveSpot = $derived(spot?.kind === 'cluster' && spot.level > level ? null : spot);
	const changeSplit = (value: string) => {
		if (spot?.kind === 'cluster' && spot.level > Number(value)) setSpot(null);
		onQuery({ split: value === '0' ? '' : value });
	};

	const colorable = $derived(sample.facets.map((f, i) => ({ f, i })).filter(({ f }) => !f.list));
	const colorBy = $derived(
		prefs.colorBy >= 0 && sample.facets[prefs.colorBy] && !sample.facets[prefs.colorBy].list
			? prefs.colorBy
			: -1
	);
	const valueColor = (facet: number, value: number) =>
		colorOfValue(sample.facets[facet].values, value);
	const colors = $derived(
		view.ids.map((id, pos) =>
			colorBy < 0
				? levelColors[level][view.cluster[pos]]
				: colorOfValue(sample.facets[colorBy].values, sample.nodes[id].f[colorBy])
		)
	);

	const shared = $derived(selected >= 0 && other >= 0 ? sharedLinks(view, selected, other) : []);
	const chain = $derived(
		!onTies && selected >= 0 && other >= 0 && !shared.length && !areLinked(view, selected, other)
			? pathBetween(view, selected, other)
			: null
	);
	const matches = $derived(searchNodes(sample, drawn, query));
	const searching = $derived(query.trim().length > 0);

	const spotted = $derived.by(() => {
		const at = liveSpot;
		if (!at) return null;
		const out = new Set<number>();
		view.ids.forEach((id, pos) => {
			if (
				at.kind === 'cluster'
					? levels[at.level].cluster[pos] === at.cluster
					: sample.nodes[id].f[at.facet] === at.value
			) {
				out.add(pos);
			}
		});
		return out;
	});

	// What the map keeps at full strength, most specific first: the pair and
	// what joins it, the picked account and its links, what the key or a list
	// narrowed it to, then whatever the search finds.
	const lit = $derived.by(() => {
		if (selected >= 0 && other >= 0) return new Set([selected, other, ...shared, ...(chain ?? [])]);
		if (selected >= 0) return new Set([selected, ...drawn.adj[selected]]);
		if (spotted) return spotted;
		return searching ? new Set(matches) : null;
	});

	// On the blocks layer: the community picked (from the key, a list or a click), on its own
	// level, which may be coarser than the map's, and the arrows to draw at that level.
	const blockAt = $derived(
		blocksAsked && liveSpot?.kind === 'cluster' && liveSpot.level <= level ? liveSpot.level : level
	);
	const pickedGroup = $derived(
		blocksAsked && liveSpot?.kind === 'cluster' && liveSpot.level <= level ? liveSpot.cluster : null
	);
	const flowLevel = $derived(
		blocksAsked ? (blockAt === level ? onBlocks : blockLevelFor(blockView, levels, blockAt)) : null
	);
	const flows = $derived(flowLevel ? flowsDrawn(flowLevel, pickedGroup) : null);
	const flowCentres = $derived(
		flowLevel
			? clusterCentres(
					blockAt === level
						? view
						: { ...view, cluster: levels[blockAt].cluster, clusters: levels[blockAt].clusters },
					blockAt > 0
				)
			: null
	);

	const nameAt = (pos: number) =>
		sample.nodes[view.ids[pos]].handle || sample.nodes[view.ids[pos]].did;
	// The account last picked here. One that arrives any other way (a link,
	// Back) is brought to the middle of the map, since nothing says it is on
	// screen.
	let pickedHere = untrack(() => selected);
	$effect(() => {
		const now = selected;
		if (now >= 0 && now !== pickedHere) untrack(() => canvas?.focusOn(now));
		pickedHere = now;
	});
	const open = (pos: number) => {
		pickedHere = pos;
		onQuery({ account: pos < 0 ? '' : nameAt(pos), with: '' });
	};
	// Another view may not draw the accounts picked in this one.
	const changeView = (id: string) => {
		const to = sample.views.find((v) => v.id === id);
		const kept = (pos: number) =>
			pos < 0 || !to || to.nodes === null || to.nodes.includes(view.ids[pos]);
		onQuery({
			view: id === sample.views[0].id ? '' : id,
			...(!kept(selected) ? { account: '', with: '' } : !kept(other) ? { with: '' } : {})
		});
	};
	const compare = (pos: number) =>
		onQuery({ with: pos < 0 || pos === selected ? '' : nameAt(pos) });
	const pair = (a: number, b: number) => {
		pickedHere = a;
		onQuery({ account: nameAt(a), with: nameAt(b) });
	};
	const one = $derived(sample.link.one);
	const many = $derived(sample.link.many);
	// On an interaction layer: from and to how many accounts, and how much.
	const tieCounts = (pos: number) => {
		if (!onTies || !ix || !tieLayer) return '';
		const n = rawCount(kindTotals(ix, pos, 'in'), onTies);
		const amount =
			tieLayer === 'all'
				? `${fmt(n)} ${n === 1 ? 'interaction' : 'interactions'}`
				: countOf(tieLayer, n);
		const to = ix.unread.has(pos) ? 'not read' : `to ${fmt(onTies.out[pos].size)}`;
		return `${amount} from ${fmt(onTies.in[pos].size)} here · ${to}`;
	};

	// A click on the map: an account opens; with one open, another is
	// compared with it, and a second click on that one opens it instead.
	// Empty ground undoes the last thing picked.
	const pick = (pos: number) => {
		if (blocksAsked) {
			const next: Spot | null =
				pos < 0 ? null : { kind: 'cluster', cluster: view.cluster[pos], level };
			setSpot(next && !sameSpot(liveSpot, next) ? next : null);
			return;
		}
		if (pos < 0) {
			if (other >= 0) compare(-1);
			else if (selected >= 0) open(-1);
			else if (liveSpot) setSpot(null);
		} else if (selected < 0 || pos === other) open(pos);
		else if (pos === selected) {
			if (other >= 0) compare(-1);
			else open(-1);
		} else compare(pos);
	};

	// On the blocks layer a dot stands for its community: the tip names the community, not the account.
	const blockTip = (pos: number): MapTip => {
		const c = view.cluster[pos];
		const size = view.cluster.filter((cl) => cl === c).length;
		const lines = [`${fmt(size)} accounts`];
		if (onBlocks) {
			const g = groupBlocks(onBlocks, c);
			lines.push(
				g.outCount
					? `Blocks other communities ${ratioText(g.outRatio, g.outCount)} as often as average`
					: 'Blocks no other community',
				g.inCount
					? `Blocked by them ${ratioText(g.inRatio, g.inCount)} as often`
					: 'Blocked by no other community'
			);
		}
		const mine = levels[blockAt].cluster[pos];
		if (flowLevel && pickedGroup !== null && mine !== pickedGroup) {
			const way = (from: number, to: number) => {
				const f = blockFlow(flowLevel, from, to);
				return `${flowLevel.clusters[from]} blocks ${flowLevel.clusters[to]}: ${ratioText(f.ratio, f.n)}`;
			};
			lines.push(way(pickedGroup, mine), way(mine, pickedGroup));
		}
		return {
			title: `Community ${view.clusters[c]}`,
			lines,
			hint:
				pickedGroup === mine
					? 'Click to show every community'
					: `Click for community ${view.clusters[c]}`
		};
	};

	const tipFor = (pos: number): MapTip => {
		if (blocksAsked) return blockTip(pos);
		const node = sample.nodes[view.ids[pos]];
		const lines = onTies
			? [
					tieCounts(pos),
					`${fmt(view.degree[pos])} ${view.degree[pos] === 1 ? one : many} · community ${view.clusters[view.cluster[pos]]}`
				]
			: [
					`${fmt(view.degree[pos])} ${view.degree[pos] === 1 ? one : many} here · community ${view.clusters[view.cluster[pos]]}`
				];
		if (colorBy >= 0) lines.push(sample.facets[colorBy].values[node.f[colorBy]].label);
		if (selected >= 0 && pos !== selected) {
			const common = sharedLinks(view, selected, pos).length;
			if (onTies && ix && tieName) {
				const who = `@${nameAt(selected)}`;
				const to = onTies.out[pos].has(selected);
				const from = onTies.in[pos].has(selected);
				const linked = areLinked(view, selected, pos);
				lines.push(
					to || from
						? [
								to ? `To ${who}: ${tieText(ix, onTies, pos, selected)}` : '',
								from ? `from ${who}: ${tieText(ix, onTies, selected, pos)}` : ''
							]
								.filter(Boolean)
								.join(' · ')
						: `No ${tieName.many} with ${who}`,
					linked ? `A ${one} of ${who}` : `Not a ${one} of ${who}`
				);
			} else {
				const linked = areLinked(view, selected, pos);
				lines.push(
					`${linked ? `A ${one}` : `Not a ${one}`} of @${nameAt(selected)} · ${fmt(common)} in common`
				);
			}
		}
		const hint =
			selected < 0
				? 'Click for details'
				: pos === selected
					? undefined
					: pos === other
						? 'Click again to open'
						: `Click to compare with @${nameAt(selected)}`;
		return { title: `@${node.handle}`, lines, hint };
	};

	const locate = (pos: number) => canvas?.focusOn(pos);
	const choose = (pos: number) => {
		if (blocksAsked) setSpot({ kind: 'cluster', cluster: view.cluster[pos], level });
		else open(pos);
		query = '';
		locate(pos);
		sheet = '';
	};

	// The field takes the focus in the same press that asked for it, or a phone keeps its keyboard down.
	const toggleFind = () => {
		const next = sheet === 'find' ? '' : 'find';
		flushSync(() => (sheet = next));
		if (next) root?.querySelector<HTMLInputElement>('.nx-find input')?.focus();
	};

	/* ── The key: what each colour is, and a way to narrow the map to it ── */

	type KeyItem = {
		spot: Spot;
		color: string;
		label: string;
		hint?: string;
		n: number;
		wide: boolean;
	};
	const keyItems = $derived.by((): KeyItem[] => {
		let items: KeyItem[];
		if (colorBy >= 0) {
			const counts = facetCounts(sample, view, colorBy);
			items = sample.facets[colorBy].values.map((value, i): KeyItem => ({
				spot: { kind: 'facet', facet: colorBy, value: i },
				color: valueColor(colorBy, i),
				label: value.label,
				hint: value.hint,
				n: counts[i],
				wide: false
			}));
		} else if (level && tops) {
			// Split finer and coloured by community, a key entry for every part (up to
			// three dozen) would fill the header: the key names the file's communities,
			// each with a strip of its parts' shades, and the panel lists the parts.
			const shades = levelColors[level];
			items = levels[0].clusters.map((label, c): KeyItem => {
				const parts = tops.flatMap((top, f) => (top === c ? [f] : []));
				const strip = parts.map(
					(f, i) => `${shades[f]} ${(100 * i) / parts.length}% ${(100 * (i + 1)) / parts.length}%`
				);
				return {
					spot: { kind: 'cluster', cluster: c, level: 0 },
					color:
						parts.length > 1 ? `linear-gradient(90deg, ${strip.join(', ')})` : shades[parts[0]],
					label: parts.length > 1 ? `${label}: ${parts.length} parts` : `Community ${label}`,
					hint: parts.length > 1 ? parts.map((f) => view.clusters[f]).join(', ') : undefined,
					n: levels[0].cluster.filter((cl) => cl === c).length,
					wide: parts.length > 1
				};
			});
		} else {
			items = view.clusters.map((label, c): KeyItem => ({
				spot: { kind: 'cluster', cluster: c, level: 0 },
				color: colorOfGroup(c),
				label: `Community ${label}`,
				n: view.cluster.filter((cl) => cl === c).length,
				wide: false
			}));
		}
		return items.filter((item) => item.n > 0);
	});

	const spotLabel = $derived(
		!liveSpot
			? null
			: liveSpot.kind === 'cluster'
				? `Community ${levels[liveSpot.level].clusters[liveSpot.cluster]}`
				: sample.facets[liveSpot.facet].values[liveSpot.value].label
	);

	const label = $derived(
		blocksAsked
			? `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities, with arrows where one community blocks another more often than the map does overall. A click picks a community; the panel beside it lists every community as a button.`
			: `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities, joined where ${
					onTies && tieName ? `one ${tieName.did} the other` : `two are ${many}`
				}. The lists beside it hold every account and community as buttons.`
	);
	const status = $derived(
		blocksAsked
			? ' · blocks between communities'
			: tieLayer && tieName
				? onTies && tieData
					? ` · ${tieName.many}, last ${tieData.days} days`
					: tieError
						? ' · interactions didn’t load'
						: ' · reading interactions…'
				: ''
	);

	/* ── The whole window ── */

	// Where the full screen grows from: the button that opened it, or a little inside the window's edges.
	const from = $derived(full ? insetOf(openerOf()) : null);
	// The page stays put underneath, and the keyboard starts inside.
	$effect(() => {
		if (!full) return;
		const page = document.documentElement;
		const before = page.style.overflow;
		page.style.overflow = 'hidden';
		untrack(() => {
			if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
		});
		return () => {
			page.style.overflow = before;
		};
	});

	// Tab stays inside while the map covers the page.
	const keepFocus = (e: KeyboardEvent) => {
		if (!root) return;
		const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
			(el) => el.getClientRects().length > 0
		);
		if (!items.length) return;
		const first = items[0];
		const last = items[items.length - 1];
		const at = document.activeElement;
		const outside = !root.contains(at) || at === root;
		if (e.shiftKey ? at === first || outside : at === last || outside) {
			e.preventDefault();
			(e.shiftKey ? last : first).focus();
		}
	};

	const onkeydown = (e: KeyboardEvent) => {
		// A dialog over the map (About) has the keyboard to itself.
		if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
		if (e.key === 'Tab') {
			if (full) keepFocus(e);
			return;
		}
		if (e.key !== 'Escape') return;
		// Escape in a field with something typed clears it first, as fields do.
		if (isEditable(e.target) && (e.target as HTMLInputElement).value) return;
		if (sheet) sheet = '';
		else if (other >= 0) onQuery({ with: '' });
		else if (selected >= 0) onQuery({ account: '', with: '' });
		else if (liveSpot) setSpot(null);
		else if (full) onClose();
		else return;
		e.preventDefault();
	};
</script>

<svelte:window {onkeydown} />

{#snippet toggle(
	on: boolean,
	onchange: (on: boolean) => void,
	name: string,
	title: string,
	icon: IconName,
	disabled = false
)}
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		aria-pressed={on}
		{disabled}
		{title}
		onclick={() => onchange(!on)}
	>
		<Icon name={icon} />
		<span class="nx-tool-label">{name}</span>
	</button>
{/snippet}

{#snippet tools()}
	<!-- Only a phone has the search and the options behind buttons. -->
	<button
		type="button"
		class="btn nx-tool nx-sheet-toggle"
		data-size="small"
		aria-expanded={sheet === 'find'}
		aria-controls={barId}
		aria-label={searching ? `Find an account: ${fmt(matches.length)} found` : 'Find an account'}
		onclick={toggleFind}
	>
		<Icon name="search" />
		{#if searching}<span>{fmt(matches.length)}</span>{/if}
	</button>
	<button
		type="button"
		class="btn nx-tool nx-sheet-toggle"
		data-size="small"
		aria-expanded={sheet === 'options'}
		aria-controls={optsId}
		aria-label="Map options"
		onclick={() => (sheet = sheet === 'options' ? '' : 'options')}
	>
		<Icon name="sliders" />
	</button>
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		onclick={() => canvas?.zoomBy(0.8)}
		disabled={zoom.atMin}
		aria-label="Zoom out"
	>
		<Icon name="minus" />
	</button>
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		onclick={() => canvas?.zoomBy(1.25)}
		disabled={zoom.atMax}
		aria-label="Zoom in"
	>
		<Icon name="plus" />
	</button>
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		onclick={() => canvas?.fitMap()}
		aria-label="Fit the map to the screen"
	>
		<Icon name="fit" />
		<span class="nx-tool-label" aria-hidden="true">Fit</span>
	</button>
	<button
		type="button"
		class="btn nx-tool nx-side-toggle"
		data-size="small"
		aria-expanded={side.open}
		aria-controls={sideId}
		aria-label={side.open ? 'Hide the panel' : 'Show the panel'}
		title={side.open ? 'Hide the panel' : 'Show the panel'}
		onclick={() => side.toggle()}
	>
		<Icon name="panel" />
		<span class="nx-tool-label" aria-hidden="true">Panel</span>
	</button>
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		onclick={() => (about = true)}
		aria-label="About this map"
	>
		<Icon name="info" />
		<span class="nx-tool-label" aria-hidden="true">About</span>
	</button>
	<!-- One button for both, so the focus has somewhere to come back to. -->
	<button
		type="button"
		class="btn nx-tool"
		data-size="small"
		onclick={full ? onClose : onFull}
		aria-label={full ? 'Close full screen' : 'Full screen'}
	>
		<Icon name={full ? 'x' : 'full'} />
		<span class="nx-tool-label" aria-hidden="true">{full ? 'Close' : 'Full screen'}</span>
	</button>
{/snippet}

<div
	bind:this={root}
	class="nx"
	data-full={full ? '' : undefined}
	data-sheet={sheet || undefined}
	role={full ? 'dialog' : 'region'}
	aria-modal={full ? 'true' : undefined}
	aria-labelledby={titleId}
	tabindex="-1"
	style:--nx-from={from}
>
	<div class="nx-head">
		<div class="nx-title">
			<i class="nx-room" aria-hidden="true"></i>
			<h1 id={titleId} class="display">Map</h1>
			<span class="mono nx-status">
				{sample.title} sample · read on {day(sample.gathered)}{status}
			</span>
		</div>
		<ul class="nx-keys" aria-label={colorBy >= 0 ? sample.facets[colorBy].label : 'Community'}>
			{#each keyItems as item (item.label)}
				<li>
					<button
						type="button"
						class="pill nx-key"
						aria-pressed={sameSpot(liveSpot, item.spot)}
						title="{fmt(item.n)} {item.n === 1 ? 'account' : 'accounts'}{item.hint
							? ` · ${item.hint}`
							: ''}. Click to show only these."
						onclick={() => setSpot(sameSpot(liveSpot, item.spot) ? null : item.spot)}
					>
						<span
							class="nx-swatch"
							data-wide={item.wide ? '' : undefined}
							style:background={item.color}
							aria-hidden="true"
						></span>
						{item.label}
					</button>
				</li>
			{/each}
		</ul>
		{#if !display.phone}
			<div class="nx-tools">{@render tools()}</div>
		{/if}
	</div>

	<div class="nx-bar-anchor">
		<div id={barId} class="nx-bar" role="toolbar" aria-label="Search and options">
			<FindBox
				{query}
				onQuery={(q) => (query = q)}
				{matches}
				rowFor={(pos) => ({
					handle: nameAt(pos),
					sub: blocksAsked
						? `Community ${view.clusters[view.cluster[pos]]}`
						: onTies
							? tieCounts(pos)
							: `${fmt(view.degree[pos])} ${many} · community ${view.clusters[view.cluster[pos]]}`
				})}
				onChoose={choose}
				onPreview={setPreview}
			/>
			<!-- The search stays out of the strip that scrolls sideways, so its list of matches isn't cut off. -->
			<!-- The menus and switches: part of the row in a wide window, a sheet of their own on a phone. -->
			<div id={optsId} class="nx-opts">
				<div class="nx-opts-head">
					<h2>Map options</h2>
					<button
						type="button"
						class="btn"
						data-size="small"
						data-kind="quiet"
						onclick={() => (sheet = '')}
					>
						Done
					</button>
				</div>
				<div class="nx-bar-strip">
					<span class="nx-bar-group">
						{#if blockView || offersTies}
							<label class="nx-select">
								<span class="sr-only">Layer</span>
								<select
									class="field"
									value={blocksAsked ? 'blocks' : tieLayer ? layer : ''}
									onchange={(e) => onQuery({ layer: e.currentTarget.value })}
								>
									<option value="">Layer: {many}</option>
									{#if blockDepth(blockView) >= 0}
										<option value="blocks">Layer: blocks</option>
									{/if}
									{#if offersTies}
										{#each INTERACTION_KINDS as kind (kind)}
											<option value={KIND_LAYERS[kind]}>Layer: {KIND_LAYERS[kind]}</option>
										{/each}
										<option value={ALL_LAYER}>Layer: all interactions</option>
									{/if}
								</select>
							</label>
						{/if}
						{#if sample.views.length > 1}
							<label class="nx-select">
								<span class="sr-only">Accounts shown</span>
								<select
									class="field"
									value={view.id}
									onchange={(e) => changeView(e.currentTarget.value)}
								>
									{#each sample.views as v (v.id)}
										<option value={v.id}>{v.label}</option>
									{/each}
								</select>
							</label>
						{/if}
						<label
							class="nx-select"
							title={blocksAsked
								? `Blocks are counted only for groups of at least ${sample.blocks?.min ?? 0} accounts, so this layer goes no finer than ${SPLITS[blockDepth(blockView)]}`
								: 'Split each community again by the links inside it, to see the smaller groups within'}
						>
							<span class="sr-only">How finely the communities are split</span>
							<select
								class="field"
								value={String(level)}
								onchange={(e) => changeSplit(e.currentTarget.value)}
							>
								{#each SPLITS.slice(0, MAX_SPLIT + 1) as name, at (name)}
									<option value={String(at)} disabled={blocksAsked && at > blockDepth(blockView)}>
										Communities: {name}
									</option>
								{/each}
							</select>
						</label>
						<label class="nx-select">
							<span class="sr-only">Colour by</span>
							<select
								class="field"
								value={String(colorBy)}
								onchange={(e) => onPrefs({ ...prefs, colorBy: Number(e.currentTarget.value) })}
							>
								{#each colorable as { f, i } (f.key)}
									<option value={String(i)}>Colour: {f.label.toLowerCase()}</option>
								{/each}
								<option value="-1">Colour: community</option>
							</select>
						</label>
						<!-- The blocks layer draws no account's lines, only arrows between communities. -->
						{#if tieLayer}
							<label class="nx-select">
								<span class="sr-only">Ties drawn</span>
								<select
									class="field"
									value={prefs.ties}
									onchange={(e) => onPrefs({ ...prefs, ties: e.currentTarget.value as TieLines })}
								>
									<option value="strong">Strongest ties</option>
									<option value="all">Every tie</option>
									<option value="none">No ties</option>
								</select>
							</label>
						{:else if !blocksAsked}
							<label class="nx-select">
								<span class="sr-only">Links drawn</span>
								<select
									class="field"
									value={prefs.links}
									onchange={(e) => onPrefs({ ...prefs, links: e.currentTarget.value as LinksMode })}
								>
									<option value="near">Closest links</option>
									<option value="all">Every link</option>
									<option value="none">No links</option>
								</select>
							</label>
						{/if}
					</span>
					<span class="nx-bar-group" role="group" aria-label="Show">
						{@render toggle(
							prefs.territories,
							(on) => onPrefs({ ...prefs, territories: on }),
							'Communities',
							'Shade the ground each community holds',
							'shapes'
						)}
						{@render toggle(
							prefs.names && !blocksAsked,
							(on) => onPrefs({ ...prefs, names: on }),
							'Names',
							blocksAsked
								? 'No names on the blocks layer: it counts communities, not accounts'
								: `Name the most ${tieName ? tieName.did : 'linked'} accounts; zooming in names more`,
							'type',
							blocksAsked
						)}
					</span>
				</div>
				{#if spotLabel && spotted}
					<button
						type="button"
						class="pill nx-only"
						onclick={() => setSpot(null)}
						title="Show every account again"
					>
						<Icon name="x" size={13} />
						<span>Only {spotLabel}: {fmt(spotted.size)}</span>
					</button>
				{/if}
			</div>
		</div>
	</div>

	<div
		class="nx-body"
		data-picked={selected >= 0 ? '' : undefined}
		data-side={side.open ? undefined : 'closed'}
	>
		<MapCanvas
			bind:this={canvas}
			{sample}
			view={drawn}
			{colors}
			clusterColors={colorBy < 0 ? levelColors[level] : undefined}
			parents={tops}
			{lit}
			{selected}
			{other}
			{shared}
			{chain}
			blocksLayer={blocksAsked}
			{flows}
			{flowCentres}
			flowNames={blocksAsked ? levels[blockAt].clusters : undefined}
			flowColors={blocksAsked && colorBy < 0 ? levelColors[blockAt] : undefined}
			{pickedGroup}
			ties={onTies}
			tieLines={prefs.ties}
			{preview}
			linksMode={blocksAsked ? 'none' : prefs.links}
			showTerritories={prefs.territories}
			showNames={prefs.names && !blocksAsked}
			plainWheel
			{openOn}
			{label}
			{tipFor}
			onPick={pick}
			onZoom={(next) => (zoom = next)}
		/>
		<div id={sideId} class="nx-side">
			{#if tieLayer && !(onTies && ix && tieData)}
				<aside class="nx-pane" aria-live="polite">
					{#if tieError}
						<p class="nx-text">{tieError}</p>
						<p>
							<button type="button" class="btn" data-size="small" onclick={() => (tieTry += 1)}>
								Try again
							</button>
						</p>
					{:else}
						<p class="sr-only">Reading the interactions…</p>
						<div aria-hidden="true"><PaneBones /></div>
					{/if}
				</aside>
			{:else if onTies && ix && tieData && tieLayer}
				<MapTiesSide
					{sample}
					{view}
					{colorBy}
					{valueColor}
					clusterColor={colorOfGroup}
					{levels}
					{level}
					{selected}
					{other}
					{shared}
					{chain}
					spot={liveSpot}
					onSpot={setSpot}
					onOpen={open}
					onCompare={compare}
					onPreview={setPreview}
					onLocate={locate}
					{ix}
					ties={onTies}
					layer={tieLayer}
					gathered={tieData.gathered}
					days={tieData.days}
					weights={prefs.weights}
					onWeights={(weights) => onPrefs({ ...prefs, weights })}
					onPair={pair}
				/>
			{:else if blocksAsked && blockView && sample.blocks}
				<MapBlocksSide
					{sample}
					{view}
					{colorBy}
					clusterColor={colorOfGroup}
					{levels}
					{level}
					spot={liveSpot}
					onSpot={setSpot}
					blocks={blockView}
					gathered={sample.blocks.gathered}
					min={sample.blocks.min}
				/>
			{:else}
				<MapSide
					{sample}
					{view}
					{colorBy}
					{valueColor}
					clusterColor={colorOfGroup}
					{levels}
					{level}
					{selected}
					{other}
					{shared}
					{chain}
					spot={liveSpot}
					onSpot={setSpot}
					onOpen={open}
					onCompare={compare}
					onPreview={setPreview}
					onLocate={locate}
				/>
			{/if}
		</div>
	</div>

	<!-- A phone's tools: on the site's dock, or at the map's own foot once the map is over the dock. -->
	{#if display.phone}
		{#if full}
			<div class="nx-foot" role="toolbar" aria-label="Map tools">{@render tools()}</div>
		{:else}
			<DockTools label="Map tools">{@render tools()}</DockTools>
		{/if}
	{/if}

	<MapAbout {sample} bind:open={about} {layer} onLayer={(next) => onQuery({ layer: next })} />
</div>
