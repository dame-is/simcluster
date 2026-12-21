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
  figures for. The day layer is the same kind of layer, drawn from the
  consumer's database instead of a file: arrows between communities for
  one UTC day's interactions, one kind or all of them, read when the layer
  is asked for (networkDays.ts, stored.ts). Its counts are for the whole
  map's communities, so it shows the view with every account, unsplit.
  The interaction layers (replies, quotes, reposts, likes,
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
	import { groupColors, PALETTE } from '#lib/map/colors.ts';
	import type { LinksMode } from '#lib/map/MapCanvas.svelte';
	import { ancestorOf, MAX_SPLIT } from '#lib/map/networkCommunities.ts';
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
	 * The colours of a facet's values, from the palette's inks (colors.ts):
	 * one each for up to four values, and the quiet grey for the value a
	 * facet marks as its background.
	 */
	const MUTED = 'var(--data-muted)';
	const colorOfValue = (values: readonly GraphFacetValue[], value: number) =>
		values[value].muted
			? MUTED
			: PALETTE[values.slice(0, value).filter((v) => !v.muted).length % PALETTE.length];

	/** How many times the address asks for the communities to be split: 0 (the file's own) to MAX_SPLIT. */
	const splitLevel = (split: string) =>
		Math.max(0, Math.min(MAX_SPLIT, Math.floor(Number(split)) || 0));
	const SPLITS = ['broad', 'finer', 'finest'];
	/** The layer of one day's interactions between communities, from the consumer's database. */
	const DAY_LAYER = 'day';
	/** The layer of interactions as they happen, from Jetstream, with the pulse from the consumer's database. */
	const LIVE_LAYER = 'live';
	const REPLAY_LAYER = 'replay';
	const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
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
	import { resolve } from '$app/paths';
	import FindBox from '#lib/map/FindBox.svelte';
	import Icon, { type IconName } from '#lib/map/Icon.svelte';
	import MapAbout from '#lib/map/MapAbout.svelte';
	import { LiveListener } from '#lib/map/live.svelte.ts';
	import {
		countHeard,
		ledgerLines,
		LIVE_KINDS,
		liveChoiceOf,
		marksNow,
		recentShown,
		zeros,
		type LiveChoice
	} from '#lib/map/live.ts';
	import MapCanvas, {
		type MapArrow,
		type MapMark,
		type MapTip,
		type ZoomState
	} from '#lib/map/MapCanvas.svelte';
	import { day, fmt, shortDay } from '#lib/map/format.ts';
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
		blockFlowTitle,
		blockLevelFor,
		blocksOfView,
		blockStrength,
		flowsDrawn,
		groupBlocks,
		ratioText
	} from '#lib/map/networkBlocks.ts';
	import {
		dayArrows,
		dayAsked,
		dayBeside,
		dayChoiceOf,
		dayCount,
		dayFigures,
		DAY_KIND_WORDS,
		DAY_KINDS,
		dayStrength,
		kindsText,
		shareText,
		type DayRow,
		type DaySummary
	} from '#lib/map/networkDays.ts';
	import { loadDay, loadDays } from '#lib/map/stored.ts';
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
	import { DEFAULT_LAYER, LINKS_LAYER, insetOf, openerOf, type GraphQuery } from '#lib/map/open.ts';
	import MapBlocksSide from '#lib/map/side/MapBlocksSide.svelte';
	import MapDaySide from '#lib/map/side/MapDaySide.svelte';
	import MapLiveSide, { type LiveGroup } from '#lib/map/side/MapLiveSide.svelte';
	import MapDayButton from '#lib/map/MapDayButton.svelte';
	import MapLiveButton from '#lib/map/MapLiveButton.svelte';
	import MapLedger from '#lib/map/MapLedger.svelte';
	import MapTimeline from '#lib/map/MapTimeline.svelte';
	import MapReplaySide from '#lib/map/side/MapReplaySide.svelte';
	import { ReplayPlayer } from '#lib/map/replay.svelte.ts';
	import {
		atAsked as atOf,
		atParam,
		HOUR,
		momentText,
		outageAt,
		playedUntil,
		replayMarks,
		sampleAt,
		weekOf,
		windowOf
	} from '#lib/map/replay.ts';
	import MapSide from '#lib/map/side/MapSide.svelte';
	import MapTiesSide from '#lib/map/side/MapTiesSide.svelte';
	import PaneBones from '#lib/map/side/PaneBones.svelte';
	import { rawCount, sameSpot, tieText, tieWords, type Spot } from '#lib/map/side/shared.ts';
	import { hasInteractions, loadInteractions } from '#lib/map/sample.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades, wheelSideways } from '#lib/ui/fades.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { panels } from '#lib/ui/panel.svelte.ts';
	import { panelPicked, panelToggled, type PanelWhy } from '#lib/map/phonePanel.ts';
	import './map.css';
	import { keys } from '#lib/keys/keys.svelte.ts';

	type Props = {
		sample: GraphSample;
		viewId: string;
		/** `live` (the default) for interactions as they happen, `blocks` for the blocks layer, `day` for a day's interactions, `replay` for the past week, `replies`, `quotes`, `reposts`, `likes` or `interactions` for the interaction layers; `links`, or anything else, is the links. */
		layer?: string;
		/** How many times the communities are split again: '' for the file's own, '1' or '2'. */
		split?: string;
		account: string;
		other: string;
		/** On the day layer: the day (YYYY-MM-DD, UTC; '' for the latest). On the day, live and replay layers: the kind ('' for all). */
		day?: string;
		kind?: string;
		/** On the replay: the moment of the playhead (`2026-12-19T14:05Z`; '' for an hour before now). */
		at?: string;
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
		layer = DEFAULT_LAYER,
		split = '',
		account,
		other: otherName,
		day: dayName = '',
		kind = '',
		at: atName = '',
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
	// In a wide window the panel beside the map can be put away, and that is kept. On a phone it
	// starts shut under the map, and a pick or the Panel button brings it up (phonePanel.ts).
	const side = panels.map;

	// The day layer counts the communities of the view with every account, and no finer. The live
	// layer listens for every account too, since the consumer follows them all.
	const daysAsked = $derived(layer === DAY_LAYER);
	const liveAsked = $derived(layer === LIVE_LAYER);
	const replayAsked = $derived(layer === REPLAY_LAYER);
	/** The layers that draw one account's interactions with another as arcs. */
	const arcsAsked = $derived(liveAsked || replayAsked);
	const wholeId = $derived((sample.views.find((v) => v.nodes === null) ?? sample.views[0]).id);
	const base = $derived(buildView(sample, daysAsked || arcsAsked ? wholeId : viewId));
	// The blocks layer: the file's figures for this view, which go only as fine as its groups are large.
	const blockView = $derived(blocksOfView(sample.blocks, base.id));
	const blocksAsked = $derived(layer === 'blocks' && blockDepth(blockView) >= 0);
	// A layer about communities, never one account: the blocks, or a day's interactions.
	const groupsOnly = $derived(blocksAsked || daysAsked);
	const level = $derived(
		blocksAsked
			? Math.min(splitLevel(split), blockDepth(blockView))
			: daysAsked
				? 0
				: splitLevel(split)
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

	// The day layer: the days there are counts for, read once, then the day shown.
	let dayList = $state.raw<DaySummary[] | null>(null);
	let dayRows = $state.raw<{ day: string; rows: DayRow[] } | null>(null);
	let dayError = $state<string | null>(null);
	let dayTry = $state(0);
	$effect(() => {
		void dayTry;
		if (!daysAsked || dayList) return;
		let live = true;
		dayError = null;
		loadDays().then(
			(days) => live && (dayList = days),
			(e) => live && (dayError = errorText(e, 'The days didn’t load.'))
		);
		return () => (live = false);
	});
	const dayChoice = $derived(dayChoiceOf(kind));
	const dayShown = $derived(daysAsked && dayList ? dayAsked(dayList, dayName) : null);
	$effect(() => {
		void dayTry;
		const shown = dayShown?.day;
		if (!shown || dayRows?.day === shown) return;
		let live = true;
		dayError = null;
		loadDay(shown).then(
			(rows) => live && (dayRows = { day: shown, rows }),
			(e) => live && (dayError = errorText(e, 'The day’s counts didn’t load.'))
		);
		return () => (live = false);
	});
	const dayFigs = $derived(
		dayShown && dayRows?.day === dayShown.day
			? dayFigures(dayRows.rows, view.clusters, dayChoice)
			: null
	);
	const dayWords = $derived(
		dayChoice === 'all'
			? { one: 'interaction', many: 'interactions', did: 'interacted with' }
			: DAY_KIND_WORDS[dayChoice]
	);
	// What the header's day button says: reading, failed, nothing counted yet, or the day drawn.
	const dayState = $derived(
		dayError ? 'error' : dayList && !dayList.length ? 'none' : dayFigs ? 'ready' : 'reading'
	);
	const dayNear = $derived(
		dayList && dayShown ? dayBeside(dayList, dayShown.day) : { before: null, after: null }
	);
	// Leaving the day layer leaves its day behind, and the kind unless the next layer shows it, so
	// the address says only what is shown.
	const changeLayer = (next: string) => {
		const keepKind =
			next === DAY_LAYER ||
			((next === LIVE_LAYER || next === REPLAY_LAYER) && liveChoiceOf(kind) !== 'all');
		onQuery({
			layer: next,
			...(next === DAY_LAYER ? {} : { day: '' }),
			...(keepKind ? {} : { kind: '' }),
			...(next === REPLAY_LAYER ? {} : { at: '' })
		});
	};
	const setDay = (next: string) => onQuery({ day: next });
	const setKind = (next: string) => onQuery({ kind: next === 'all' ? '' : next });

	// The live layer: Jetstream's interactions between the accounts on the map, and the pulse.
	const live = new LiveListener();
	const liveDids = $derived(base.ids.map((id) => sample.nodes[id].did));
	$effect(() => {
		if (!liveAsked) return;
		const dids = liveDids;
		untrack(() => live.open(dids));
		return () => live.close();
	});
	$effect(() => {
		const look = () => live.seen(document.visibilityState === 'visible');
		look();
		document.addEventListener('visibilitychange', look);
		return () => document.removeEventListener('visibilitychange', look);
	});
	const liveChoice = $derived<LiveChoice>(liveChoiceOf(kind));

	// The replay: the past week from the cluster's database, an hour at a time, and a playhead.
	const player = new ReplayPlayer();
	$effect(() => {
		if (!replayAsked) return;
		const dids = liveDids;
		untrack(() => {
			const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
			player.open(dids, atOf(atName, weekOf(Date.now())), calm);
			wroteAt = atName;
		});
		return () => player.close();
	});
	// The playhead goes in the address once it stops: a link opens the replay at that moment.
	let wroteAt = '';
	$effect(() => {
		if (!replayAsked || player.playing) return;
		const next = atParam(player.at);
		if (next === untrack(() => atName)) return;
		const wait = setTimeout(() => {
			wroteAt = next;
			onQuery({ at: next });
		}, 300);
		return () => clearTimeout(wait);
	});
	// A moment asked for from outside (Back, or a link opened in place) moves the playhead.
	$effect(() => {
		if (!replayAsked) return;
		const asked = atName;
		untrack(() => {
			if (asked === wroteAt) return;
			wroteAt = asked;
			const t = atOf(asked, player.span);
			if (t !== null) player.seek(t);
		});
	});
	// Out of sight, the replay stops playing.
	$effect(() => {
		const look = () => {
			if (document.visibilityState !== 'visible') player.play(false);
		};
		document.addEventListener('visibilitychange', look);
		return () => document.removeEventListener('visibilitychange', look);
	});

	// What the map draws: the links' view, the same one with ties for links, or on the blocks
	// layer with every dot one size, so no account stands out from its community.
	const drawn = $derived(
		onTies
			? tiesView(view, onTies)
			: groupsOnly
				? { ...view, r: view.r.map(() => BLOCK_DOT) }
				: view
	);
	// A layer about communities picks communities, not accounts: one picked elsewhere waits for the way back.
	const selected = $derived(groupsOnly ? -1 : findNode(sample, view, account));
	const found = $derived(selected >= 0 ? findNode(sample, view, otherName) : -1);
	// The live layer and the replay show one account's interactions at most, never a pair.
	const other = $derived(found === selected || arcsAsked ? -1 : found);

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

	// What the panel is describing, if anything: an account (and the one it is compared with), or
	// a community or a value of the key. A new one brings the phone's panel up.
	const pickKey = $derived(
		selected >= 0
			? `account ${selected} ${other}`
			: liveSpot?.kind === 'cluster'
				? `community ${liveSpot.level} ${liveSpot.cluster}`
				: liveSpot
					? `value ${liveSpot.facet} ${liveSpot.value}`
					: ''
	);
	let phoneWhy = $state<PanelWhy>(untrack(() => panelPicked(null, pickKey !== '')));
	$effect(() => {
		const picked = pickKey !== '';
		untrack(() => (phoneWhy = panelPicked(phoneWhy, picked)));
	});
	const sideUp = $derived(display.phone ? phoneWhy !== null : side.open);
	const toggleSide = () => {
		if (display.phone) phoneWhy = panelToggled(phoneWhy);
		else side.toggle();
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

	// On the live layer: where each account is, the one picked, and what has been heard.
	const posOf = $derived(new Map(view.ids.map((id, pos) => [sample.nodes[id].did, pos])));
	const pickedDid = $derived(
		arcsAsked && selected >= 0 ? sample.nodes[view.ids[selected]].did : null
	);
	const liveName = (did: string) => {
		const pos = posOf.get(did);
		return pos === undefined ? did : nameAt(pos);
	};
	const liveColor = (did: string) => {
		const pos = posOf.get(did);
		return pos === undefined ? MUTED : colors[pos];
	};
	const liveMarks = $derived.by((): MapMark[] | null => {
		if (!liveAsked) return null;
		return marksNow(live.heard, live.markTime, liveChoice, pickedDid).flatMap((h) => {
			const from = posOf.get(h.actor);
			const to = posOf.get(h.subject);
			return from === undefined || to === undefined
				? []
				: [{ key: h.id, from, to, color: colors[from] }];
		});
	});
	const liveCounts = $derived(
		liveAsked
			? countHeard(
					live.heard,
					(did) => {
						const pos = posOf.get(did);
						return pos === undefined ? -1 : view.cluster[pos];
					},
					liveChoice,
					pickedDid
				)
			: null
	);
	const liveRecent = $derived(liveAsked ? recentShown(live.heard, liveChoice, pickedDid) : []);
	// The ledger on the map tells the same by community, always the broadest, whatever the split.
	const liveLedger = $derived(
		liveAsked
			? ledgerLines(
					live.heard,
					(did) => {
						const pos = posOf.get(did);
						return pos === undefined ? -1 : levels[0].cluster[pos];
					},
					liveChoice,
					pickedDid
				)
			: []
	);
	const groupOfDid = (did: string) => {
		const pos = posOf.get(did);
		return pos === undefined ? -1 : view.cluster[pos];
	};

	// On the replay: the arcs behind the playhead, the hour it is in counted, and the latest before it.
	const replayDrawn = $derived.by((): MapMark[] | null => {
		if (!replayAsked) return null;
		const played = player.playedBetween(player.at - player.trail, player.at);
		return replayMarks(played, player.at, player.trail, liveChoice, pickedDid, player.calm).flatMap(
			(p) => {
				const from = posOf.get(p.actor);
				const to = posOf.get(p.subject);
				return from === undefined || to === undefined
					? []
					: [{ key: p.id, from, to, color: colors[from], strength: p.strength }];
			}
		);
	});
	const replayHour = $derived(replayAsked ? player.current : undefined);
	const replayCounts = $derived(
		replayHour?.state === 'ready'
			? countHeard(replayHour.played, groupOfDid, liveChoice, pickedDid)
			: { kinds: zeros(), between: 0, inside: 0 }
	);
	const replayRecent = $derived(
		replayAsked
			? recentShown(
					playedUntil(player.playedBetween(player.at - HOUR, player.at), player.at),
					liveChoice,
					pickedDid
				)
			: []
	);
	// The communities at their broadest, as the pulse counts them.
	const liveGroups = $derived<LiveGroup[]>(
		levels[0].clusters.map((name, c) => ({
			name,
			size: levels[0].cluster.reduce((n, at) => n + (at === c ? 1 : 0), 0),
			color: colorOfGroup(c, 0)
		}))
	);
	const liveWords = $derived(
		liveChoice === 'all'
			? { many: 'interactions', did: 'interacts with' }
			: DAY_KIND_WORDS[liveChoice]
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
		groupsOnly && liveSpot?.kind === 'cluster' && liveSpot.level <= level ? liveSpot.level : level
	);
	const pickedGroup = $derived(
		groupsOnly && liveSpot?.kind === 'cluster' && liveSpot.level <= level ? liveSpot.cluster : null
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
			: daysAsked
				? clusterCentres(view)
				: null
	);
	// The arrows the map draws: the blocks out of proportion, or the day's interactions between
	// communities, every one to and from the community picked where one is.
	const arrows = $derived.by((): MapArrow[] | null => {
		if (flows && flowLevel)
			return flows.map((f) => ({
				from: f.from,
				to: f.to,
				strength: blockStrength(f.ratio),
				title: blockFlowTitle(f, flowLevel.clusters)
			}));
		if (!dayFigs || !dayShown) return null;
		const names = view.clusters;
		return dayArrows(dayFigs)
			.filter((f) => pickedGroup === null || f.from === pickedGroup || f.to === pickedGroup)
			.map((f) => ({
				from: f.from,
				to: f.to,
				strength: dayStrength(f.share),
				title:
					dayChoice === 'all'
						? `${names[f.from]} → ${names[f.to]}: ${dayCount('all', f.n)} on ${day(dayShown.day)} (${kindsText(f.kinds)}), ${shareText(f.share)} of the day’s with each kind counted the same`
						: `${names[f.from]} → ${names[f.to]}: ${dayCount(dayChoice, f.n)} on ${day(dayShown.day)}, ${shareText(f.share)} of the day’s ${dayWords.many} in the cluster`
			}));
	});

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
		// The live layer and the replay narrow to one account, picked or let go with a click; they compare none.
		if (arcsAsked) {
			if (pos >= 0 && pos !== selected) open(pos);
			else if (selected >= 0) open(-1);
			else if (liveSpot) setSpot(null);
			return;
		}
		if (groupsOnly) {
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

	// On the day layer, as on the blocks layer, a dot stands for its community.
	const dayTip = (pos: number): MapTip => {
		const c = view.cluster[pos];
		const size = view.cluster.filter((cl) => cl === c).length;
		const lines = [`${fmt(size)} accounts`];
		if (dayFigs) {
			lines.push(
				`To other communities: ${dayCount(dayChoice, dayFigs.given[c])}`,
				`From them: ${dayCount(dayChoice, dayFigs.got[c])}`
			);
			if (pickedGroup !== null && pickedGroup !== c) {
				const n = (from: number, to: number) =>
					dayFigs.flows.find((f) => f.from === from && f.to === to)?.n ?? 0;
				const names = view.clusters;
				lines.push(
					`${names[pickedGroup]} → ${names[c]}: ${dayCount(dayChoice, n(pickedGroup, c))}`,
					`${names[c]} → ${names[pickedGroup]}: ${dayCount(dayChoice, n(c, pickedGroup))}`
				);
			}
		}
		return {
			title: `Community ${view.clusters[c]}`,
			lines,
			hint:
				pickedGroup === c
					? 'Click to show every community'
					: `Click for community ${view.clusters[c]}`
		};
	};

	const tipFor = (pos: number): MapTip => {
		if (blocksAsked) return blockTip(pos);
		if (daysAsked) return dayTip(pos);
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
		if (groupsOnly) setSpot({ kind: 'cluster', cluster: view.cluster[pos], level });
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
		replayAsked
			? `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities. Replay of the past week at ${momentText(player.at)}: an arc for each time one account ${liveChoice === 'all' ? 'interacted with' : liveWords.did} another just before that moment. The bar under the map moves through the week; the panel beside it counts the hour.`
			: liveAsked
				? `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities. Live: an arc appears for a moment each time one account ${liveChoice === 'all' ? 'interacts with' : liveWords.did} another. A click picks an account; the panel beside it counts what has been heard.`
				: daysAsked
					? `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities, with arrows for the ${dayWords.many} between communities on ${dayShown ? day(dayShown.day) : 'one day'}. A click picks a community; the panel beside it counts every pair.`
					: blocksAsked
						? `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities, with arrows where one community blocks another more often than the map does overall. A click picks a community; the panel beside it lists every community as a button.`
						: `Map of ${fmt(view.ids.length)} accounts in ${view.clusters.length} communities, joined where ${
								onTies && tieName ? `one ${tieName.did} the other` : `two are ${many}`
							}. The lists beside it hold every account and community as buttons.`
	);
	// What the line after the room's name adds for each layer. The day and live layers have a button instead.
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

	// The map's keys are its own while it is open: the site's shortcuts leave them alone (src/lib/keys).
	$effect(() => keys.claim('map'));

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
		aria-expanded={sideUp}
		aria-controls={sideId}
		aria-label={sideUp ? 'Hide the panel' : 'Show the panel'}
		title={sideUp ? 'Hide the panel' : 'Show the panel'}
		onclick={toggleSide}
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
	data-live-paused={liveAsked && live.paused ? '' : undefined}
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
			{#if replayAsked}
				<span class="mono nx-status">Replay · {momentText(player.at)}</span>
			{:else if liveAsked}
				<!-- On the live layer the line gives way to a short button that opens the details. -->
				<MapLiveButton
					id="{uid}-live"
					stream={live.stream}
					paused={live.paused}
					pulse={live.pulse}
					pulseError={live.pulseError}
					listened={live.listened}
					gapped={live.gapped}
					heard={live.heard.length}
					onPause={(on) => live.pause(on)}
					onReplay={() => changeLayer(REPLAY_LAYER)}
					onLeave={() => changeLayer(LINKS_LAYER)}
				/>
			{:else if daysAsked}
				<!-- So does the day layer's, which keeps the sample's name and date in its box. -->
				<MapDayButton
					id="{uid}-day"
					phase={dayState}
					shown={dayShown?.day ?? null}
					choice={dayChoice}
					words={dayWords.many}
					total={dayFigs?.total ?? null}
					between={dayFigs?.between ?? null}
					error={dayError}
					sampleTitle={sample.title}
					gathered={sample.gathered}
					before={dayNear.before}
					after={dayNear.after}
					onDay={setDay}
					onRetry={() => (dayTry += 1)}
					onLeave={() => changeLayer(LINKS_LAYER)}
				/>
			{:else}
				<span class="mono nx-status">
					{sample.title} sample · read on {day(sample.gathered)}{status}
				</span>
			{/if}
		</div>
		<!-- The key, and after it the way to Crossings. -->
		<div class="nx-key-row">
			<ul
				class="nx-keys"
				{@attach fades}
				{@attach wheelSideways}
				aria-label={colorBy >= 0 ? sample.facets[colorBy].label : 'Community'}
			>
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
			<!-- The game the three communities play across their borders (src/routes/map/crossings). -->
			<a class="nx-link" href={resolve('/map/crossings')}>Crossings</a>
		</div>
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
					sub: groupsOnly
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
				<div class="nx-bar-strip" {@attach fades} {@attach wheelSideways}>
					<span class="nx-bar-group">
						<label class="nx-select">
							<span class="sr-only">Layer</span>
							<select
								class="field"
								value={blocksAsked
									? 'blocks'
									: daysAsked
										? DAY_LAYER
										: liveAsked
											? LIVE_LAYER
											: replayAsked
												? REPLAY_LAYER
												: tieLayer
													? layer
													: LINKS_LAYER}
								onchange={(e) => changeLayer(e.currentTarget.value)}
							>
								<option value={LINKS_LAYER}>Layer: {many}</option>
								{#if blockDepth(blockView) >= 0}
									<option value="blocks">Layer: blocks</option>
								{/if}
								{#if offersTies}
									{#each INTERACTION_KINDS as tieKind (tieKind)}
										<option value={KIND_LAYERS[tieKind]}>Layer: {KIND_LAYERS[tieKind]}</option>
									{/each}
									<option value={ALL_LAYER}>Layer: all interactions</option>
								{/if}
								<option value={DAY_LAYER}>Layer: one day</option>
								<option value={LIVE_LAYER}>Layer: live</option>
								<option value={REPLAY_LAYER}>Layer: replay of the week</option>
							</select>
						</label>
						{#if arcsAsked}
							<label class="nx-select">
								<span class="sr-only">Kind of interaction</span>
								<select
									class="field"
									value={liveChoice}
									onchange={(e) => setKind(e.currentTarget.value)}
								>
									<option value="all">Kind: every kind</option>
									{#each LIVE_KINDS as liveKind (liveKind)}
										<option value={liveKind}>Kind: {DAY_KIND_WORDS[liveKind].many}</option>
									{/each}
								</select>
							</label>
						{/if}
						{#if daysAsked}
							<label class="nx-select" title="Days are whole days in UTC">
								<span class="sr-only">Day</span>
								<select
									class="field"
									value={dayShown?.day ?? ''}
									disabled={!dayList?.length}
									onchange={(e) => setDay(e.currentTarget.value)}
								>
									{#if dayList?.length}
										{#each [...dayList].reverse() as d (d.day)}
											<option value={d.day}>Day: {shortDay(d.day)}</option>
										{/each}
									{:else}
										<option value="">
											Day: {dayList ? 'none yet' : dayError ? 'didn’t load' : 'reading…'}
										</option>
									{/if}
								</select>
							</label>
							<label class="nx-select">
								<span class="sr-only">Kind of interaction</span>
								<select
									class="field"
									value={dayChoice}
									onchange={(e) => setKind(e.currentTarget.value)}
								>
									<option value="all">Kind: all but blocks</option>
									{#each DAY_KINDS as dayKind (dayKind)}
										<option value={dayKind}>Kind: {DAY_KIND_WORDS[dayKind].many}</option>
									{/each}
								</select>
							</label>
						{/if}
						{#if sample.views.length > 1}
							<label
								class="nx-select"
								title={daysAsked
									? 'The day’s counts are for the communities of the map with every account'
									: liveAsked
										? 'The live layer listens for every account on the map'
										: replayAsked
											? 'The replay plays every account on the map'
											: undefined}
							>
								<span class="sr-only">Accounts shown</span>
								<select
									class="field"
									value={view.id}
									disabled={daysAsked || arcsAsked}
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
								: daysAsked
									? 'The day’s counts are for the broad communities only'
									: 'Split each community again by the links inside it, to see the smaller groups within'}
						>
							<span class="sr-only">How finely the communities are split</span>
							<select
								class="field"
								value={String(level)}
								onchange={(e) => changeSplit(e.currentTarget.value)}
							>
								{#each SPLITS.slice(0, MAX_SPLIT + 1) as name, at (name)}
									<option
										value={String(at)}
										disabled={(blocksAsked && at > blockDepth(blockView)) || (daysAsked && at > 0)}
									>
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
						<!-- A layer about communities draws no account's lines, only arrows between communities. -->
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
						{:else if !groupsOnly && !arcsAsked}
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
							prefs.names && !groupsOnly,
							(on) => onPrefs({ ...prefs, names: on }),
							'Names',
							groupsOnly
								? `No names on the ${blocksAsked ? 'blocks' : 'day'} layer: it counts communities, not accounts`
								: `Name the most ${tieName ? tieName.did : 'linked'} accounts; zooming in names more`,
							'type',
							groupsOnly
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
		data-replay={replayAsked ? '' : undefined}
		data-side={sideUp ? undefined : 'closed'}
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
			{groupsOnly}
			flows={arrows}
			{flowCentres}
			flowColors={groupsOnly && colorBy < 0 ? levelColors[blockAt] : undefined}
			{pickedGroup}
			ties={onTies}
			marks={liveMarks ?? replayDrawn}
			spokes={!arcsAsked}
			tieLines={prefs.ties}
			{preview}
			linksMode={groupsOnly || arcsAsked ? 'none' : prefs.links}
			showTerritories={prefs.territories}
			showNames={prefs.names && !groupsOnly}
			plainWheel
			{openOn}
			{label}
			{tipFor}
			onPick={pick}
			onZoom={(next) => (zoom = next)}
		>
			{#if liveAsked}
				<MapLedger
					lines={liveLedger}
					names={levels[0].clusters}
					colors={colorBy < 0 ? levelColors[0] : undefined}
					now={live.now}
				/>
			{/if}
		</MapCanvas>
		{#if replayAsked}
			<MapTimeline
				span={player.span}
				samples={player.samples}
				outages={player.outages}
				lineError={player.lineError}
				at={player.at}
				playing={player.playing}
				speed={player.speed}
				reading={replayHour === undefined || replayHour.state === 'loading'}
				onSeek={(t) => player.seek(t)}
				onPlay={(on) => player.play(on)}
				onSpeed={(id) => player.setSpeed(id)}
				onLive={() => changeLayer(LIVE_LAYER)}
			/>
		{/if}
		<div id={sideId} class="nx-side">
			<div class="nx-side-scroll" {@attach fades}>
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
				{:else if replayAsked}
					<MapReplaySide
						at={player.at}
						sample={player.samples ? sampleAt(player.samples, player.at) : null}
						lineStart={player.samples ? (player.samples[0]?.at ?? player.span.to) : null}
						lineError={player.lineError}
						outage={player.outages ? outageAt(player.outages, player.at) : null}
						hourStart={windowOf(player.at)}
						hour={replayHour}
						counts={replayCounts}
						recent={replayRecent}
						choice={liveChoice}
						picked={pickedDid ? liveName(pickedDid) : null}
						nameOf={liveName}
						colorOf={liveColor}
						onKind={setKind}
						onPick={(did) => open(did === null ? -1 : (posOf.get(did) ?? -1))}
						onRetry={() => player.retry()}
					/>
				{:else if liveAsked && liveCounts}
					<MapLiveSide
						groups={liveGroups}
						stream={live.stream}
						pulse={live.pulse}
						pulseError={live.pulseError}
						listened={live.listened}
						gapped={live.gapped}
						counts={liveCounts}
						off={live.off}
						recent={liveRecent}
						now={live.now}
						choice={liveChoice}
						picked={pickedDid ? liveName(pickedDid) : null}
						nameOf={liveName}
						colorOf={liveColor}
						onKind={setKind}
						onPick={(did) => open(did === null ? -1 : (posOf.get(did) ?? -1))}
					/>
				{:else if daysAsked}
					<MapDaySide
						{sample}
						{view}
						{colorBy}
						clusterColor={colorOfGroup}
						{level}
						spot={liveSpot}
						onSpot={setSpot}
						days={dayList}
						shown={dayShown}
						figures={dayFigs}
						choice={dayChoice}
						error={dayError}
						onRetry={() => (dayTry += 1)}
						onDay={setDay}
						onKind={setKind}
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
	</div>

	<!-- A phone's tools: on the site's dock, or at the map's own foot once the map is over the dock. -->
	{#if display.phone}
		{#if full}
			<div class="nx-foot" role="toolbar" aria-label="Map tools">{@render tools()}</div>
		{:else}
			<DockTools label="Map tools">{@render tools()}</DockTools>
		{/if}
	{/if}

	<MapAbout {sample} bind:open={about} {layer} onLayer={changeLayer} />
</div>
