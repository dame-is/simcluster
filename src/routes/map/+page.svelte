<!--
  The Map room: the simcluster's social graph as a map you can pan, zoom
  and pick accounts on. The explorer is the room; it fills the window under
  the site's header, and takes the whole window while the address ends in
  `#graph`.

  The address holds what is being looked at (`?view=`, `?layer=`, `?split=`,
  `?account=`, `?with=`), so a link reopens it, and picking on the map
  replaces the address rather than adding to it, so Back never has to walk
  through every dot that was clicked (src/lib/map/open.ts).

  The map, its data and its analysis were ported from aturi.to's Social
  graph explorer (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  src/components/tools/SocialGraph.tsx), where the code is GPL-3.0-or-later. Here
  it is under this repository's MIT licence. See docs/map.md.
-->
<script lang="ts">
	import { page } from '$app/state';
	import MapExplorer, { DEFAULT_PREFS, type GraphPrefs } from '#lib/map/MapExplorer.svelte';
	import { day, fmt } from '#lib/map/format.ts';
	import { nodeNamed, viewFor } from '#lib/map/networkGraph.ts';
	import {
		closeGraph,
		isGraphHash,
		openGraph,
		readGraphQuery,
		setGraphQuery
	} from '#lib/map/open.ts';
	import { GRAPH_SAMPLES, loadGraphSample } from '#lib/map/sample.ts';
	import { roomById } from '#lib/rooms.ts';
	import { SITE_NAME } from '#lib/site.ts';

	const room = roomById('map')!;
	const SAMPLE = GRAPH_SAMPLES[0];

	// The graph is one file, fetched when the room opens; a failed read can be tried again.
	let reading = $state(loadGraphSample(SAMPLE.id));
	const retry = () => (reading = loadGraphSample(SAMPLE.id));

	const query = $derived(readGraphQuery(page.url));
	const full = $derived(isGraphHash(page.url.hash));
	let prefs = $state.raw<GraphPrefs>(DEFAULT_PREFS);
</script>

<svelte:head>
	<title>{room.name} · {SITE_NAME}</title>
	<meta name="description" content={room.blurb} />
</svelte:head>

<div class="room">
	{#await reading}
		<p class="wait" role="status">Reading the map…</p>
	{:then sample}
		{#if query.account && nodeNamed(sample, query.account) < 0}
			<p class="notice" role="alert">
				“{query.account}” isn’t in this graph. For now the map draws only the {sample.title} sample:
				{fmt(sample.nodes.length)} accounts, read on {day(sample.gathered)}.
			</p>
		{/if}
		<div class="explorer">
			<MapExplorer
				{sample}
				viewId={viewFor(sample, query.view, query.account)}
				layer={query.layer}
				split={query.split}
				account={query.account}
				other={query.with}
				{prefs}
				onPrefs={(next) => (prefs = next)}
				{full}
				onQuery={setGraphQuery}
				onFull={openGraph}
				onClose={closeGraph}
			/>
		</div>
	{:catch error}
		<div class="wait" role="alert">
			<p>{error instanceof Error ? error.message : 'The map’s data didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={retry}>Try again</button>
		</div>
	{/await}
</div>

<style>
	/* The room is exactly the window under the header: the map scrolls inside itself, never the page. */
	.room {
		display: flex;
		flex-direction: column;
		height: calc(100dvh - var(--header-h));
		min-height: 0;
	}

	.explorer {
		flex: 1;
		min-height: 0;
	}

	.wait {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: var(--page-edge);
		color: var(--text-tertiary);
		text-align: center;
	}

	.notice {
		padding: 8px max(16px, env(safe-area-inset-right, 0px)) 8px
			max(16px, env(safe-area-inset-left, 0px));
		font-size: 0.86rem;
		color: var(--danger);
		background: var(--danger-soft);
		border-bottom: var(--edge) solid var(--danger-border);
	}
</style>
