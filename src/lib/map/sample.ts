/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
 * src/components/explore/network/useGraphSample.ts and NetworkPortrait.tsx).
 * Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */

import { asset } from '$app/paths';
import { parseGraph, type GraphSample } from '#lib/map/networkGraph.ts';
import { parseInteractions, type InteractionFile } from '#lib/map/networkInteractions.ts';
import { parsePortraits, type PortraitFile } from '#lib/map/networkPortraits.ts';

/**
 * The graphs that ship with the map. Each is one static file under
 * static/graph, fetched when the Map room opens rather than bundled, so the
 * rest of the site never pays for it. `portraits` is the second file beside
 * it, where a graph has one (scripts/graph-analysis writes it), and
 * `interactions` the third (scripts/gather-graph-interactions.mjs), read
 * only when one of the interaction layers is asked for.
 */
export const GRAPH_SAMPLES = [
	{
		id: 'simcluster',
		title: 'Simcluster',
		graph: asset('graph/simcluster.json'),
		portraits: asset('graph/simcluster-portraits.json') as string | null,
		interactions: asset('graph/simcluster-interactions.json') as string | null
	}
] as const;

const graphs = new Map<string, Promise<GraphSample>>();

/** A built-in graph, read once per visit and checked. A failed read is tried again next time, not kept. */
export function loadGraphSample(id: string): Promise<GraphSample> {
	let pending = graphs.get(id);
	if (!pending) {
		const entry = GRAPH_SAMPLES.find((s) => s.id === id);
		pending = entry
			? fetch(entry.graph)
					.then((res) => {
						if (!res.ok) throw new Error(`The map's data didn't load (${res.status}).`);
						return res.json();
					})
					.then(parseGraph)
			: Promise.reject(new Error(`There is no graph called ${id}.`));
		pending.catch(() => graphs.delete(id));
		graphs.set(id, pending);
	}
	return pending;
}

const portraits = new Map<string, Promise<PortraitFile | null>>();

/** A graph's community portraits, read once per visit. A graph with no portraits file is not an error: its communities have none. A failed read is tried again next time. */
export function loadPortraits(id: string): Promise<PortraitFile | null> {
	let pending = portraits.get(id);
	if (!pending) {
		const url = GRAPH_SAMPLES.find((s) => s.id === id)?.portraits;
		pending = url
			? fetch(url)
					.then((res) => {
						if (res.status === 404) return null;
						if (!res.ok) throw new Error(`The portraits didn't load (${res.status}).`);
						return res.json();
					})
					.then((raw) => (raw ? parsePortraits(raw) : null))
			: Promise.resolve(null);
		pending.catch(() => portraits.delete(id));
		portraits.set(id, pending);
	}
	return pending;
}

/** Whether a graph has interaction layers to offer, before they are read. */
export const hasInteractions = (id: string) =>
	!!GRAPH_SAMPLES.find((s) => s.id === id)?.interactions;

const interactions = new Map<string, Promise<InteractionFile>>();

/** A graph's interactions, read once per visit and checked. A failed read is tried again next time. */
export function loadInteractions(id: string): Promise<InteractionFile> {
	let pending = interactions.get(id);
	if (!pending) {
		const url = GRAPH_SAMPLES.find((s) => s.id === id)?.interactions;
		pending = url
			? fetch(url)
					.then((res) => {
						if (!res.ok) throw new Error(`The interactions didn't load (${res.status}).`);
						return res.json();
					})
					.then(parseInteractions)
			: Promise.reject(new Error(`${id} has no interactions.`));
		pending.catch(() => interactions.delete(id));
		interactions.set(id, pending);
	}
	return pending;
}
