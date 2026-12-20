<!--
  The Map room: the simcluster's social graph as a map you can pan, zoom
  and pick accounts on. The explorer is the room; it fills the window under
  the site's bar (over the dock, on a phone), and takes the whole window
  while the address ends in `#graph`.

  The address holds what is being looked at (`?view=`, `?layer=`, `?split=`,
  `?account=`, `?with=`, and on the day layer `?day=` and `?kind=`), so a link reopens it, and picking on the map
  replaces the address rather than adding to it, so Back never has to walk
  through every dot that was clicked (src/lib/map/open.ts). With no `?layer=`
  the map is live; the mutuals are `?layer=links`.

  The map, its data and its analysis were ported from aturi.to's Social
  graph explorer (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  src/components/tools/SocialGraph.tsx), where the code is GPL-3.0-or-later. Here
  it is under this repository's MIT licence. See docs/map.md.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { gate } from '#lib/atproto/access.svelte.ts';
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
	import PaneBones from '#lib/map/side/PaneBones.svelte';
	import Loader from '#lib/ui/Loader.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('map')!;
	const SAMPLE = GRAPH_SAMPLES[0];
	const door = $derived(gate(room));

	// The graph is one file, fetched once the room lets you in (loadGraphSample keeps it for the
	// visit, and forgets a failed read, so trying again reads it afresh).
	let tries = $state(0);
	const reading = $derived.by(() => {
		void tries; // read here so that Try again asks once more
		return door.kind === 'open' ? loadGraphSample(SAMPLE.id) : null;
	});
	const retry = () => tries++;

	const query = $derived(readGraphQuery(page.url));
	const full = $derived(isGraphHash(page.url.hash));
	let prefs = $state.raw<GraphPrefs>(DEFAULT_PREFS);
</script>

<!-- Shut, the room is drawn like the others, and RoomShell gives the page its title. -->
<svelte:head>
	{#if reading}
		<title>{room.name} · {SITE_NAME}</title>
		<meta name="description" content={room.blurb} />
	{/if}
</svelte:head>

{#if !reading}
	<RoomShell {room} />
{:else}
	<div class="room">
		<Skeleton of={reading} label="Reading the map…" fill>
			<!--
			  The explorer's own frame (src/lib/map/map.css), with the mark going
			  round where the map will be drawn.
			-->
			{#snippet bones()}
				<div class="nx">
					<div class="nx-head">
						<div class="nx-title">
							<i class="nx-room"></i>
							<h1 class="display">{room.name}</h1>
							<span class="mono nx-status"><i class="bone" style:--bone-w="19em"></i></span>
						</div>
						{#if !display.phone}
							<div class="nx-keys">
								{#each { length: 3 }, i (i)}
									<i class="bone" data-shape="block" style:--bone-w="7.4em" style:--bone-h="26px"
									></i>
								{/each}
							</div>
							<div class="row">
								{#each [2.1, 2.1, 3.6, 4.6, 4.8, 6.6] as w, i (i)}
									<i class="bone" data-shape="block" style:--bone-w="{w}em" style:--bone-h="32px"
									></i>
								{/each}
							</div>
						{/if}
					</div>
					{#if !display.phone}
						<div class="nx-bar">
							{#each [19, 9.5, 7.6, 9.4, 10, 6.8] as w, i (i)}
								<i class="bone" data-shape="block" style:--bone-w="{w}em" style:--bone-h="32px"></i>
							{/each}
						</div>
					{/if}
					<div class="nx-body">
						<div class="nx-canvas still">
							<Loader label="Reading the map…" size={display.phone ? 96 : 132} />
						</div>
						<div class="nx-side">
							<div class="nx-side-scroll"><div class="nx-pane"><PaneBones /></div></div>
						</div>
					</div>
				</div>
			{/snippet}

			{#snippet children(sample)}
				<div class="stack">
					{#if query.account && nodeNamed(sample, query.account) < 0}
						<p class="notice" role="alert">
							“{query.account}” isn’t in this graph. For now the map draws only the {sample.title}
							sample:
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
							day={query.day}
							kind={query.kind}
							at={query.at}
							{prefs}
							onPrefs={(next) => (prefs = next)}
							{full}
							onQuery={setGraphQuery}
							onFull={openGraph}
							onClose={closeGraph}
						/>
					</div>
				</div>
			{/snippet}

			{#snippet failed(error)}
				<div class="wait" role="alert">
					<p>{error instanceof Error ? error.message : 'The map’s data didn’t load.'}</p>
					<button type="button" class="btn" data-size="small" onclick={retry}>Try again</button>
				</div>
			{/snippet}
		</Skeleton>
	</div>
{/if}

<style>
	/* The room is exactly the window less the site's bar: the map scrolls inside itself, never the page. */
	.room {
		display: flex;
		flex-direction: column;
		height: calc(100dvh - var(--bar-h));
		min-height: 0;
		padding-top: var(--inset-top);
		padding-bottom: var(--dock-space);
	}

	/* A notice, if there is one, and the explorer under it with the rest of the height. */
	.stack {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	.explorer {
		flex: 1;
		min-height: 0;
	}

	.wait {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		height: 100%;
		padding: var(--page-edge);
		color: var(--text-tertiary);
		text-align: center;
	}

	/* The bones of the explorer's frame: the window's controls in a row, and nothing to drag yet. */
	.row {
		display: flex;
		gap: 6px;
	}

	.still {
		display: grid;
		place-items: center;
		cursor: default;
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
