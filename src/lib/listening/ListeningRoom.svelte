<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import Columns from '#lib/landmarks/Columns.svelte';
	import Who from '#lib/landmarks/Who.svelte';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import ChartList from './ChartList.svelte';
	import Films from './Films.svelte';
	import Listen from './Listen.svelte';
	import { listening } from './listening.svelte.ts';
	import NowPlaying from './NowPlaying.svelte';
	import type { Bucket, Window } from './plays.ts';
	import Shelf from './Shelf.svelte';

	/**
	 * The room's inside: who is playing what right now, what the cluster has
	 * listened to today or this week, and the music people here have put up
	 * on plyr.fm, to play. Its state is in listening.svelte.ts. The films people
	 * here have watched are a shelf of their own (Films.svelte).
	 */

	const WINDOWS: { id: Window; name: string }[] = [
		{ id: 'today', name: 'Today' },
		{ id: 'week', name: 'This week' }
	];
	const FEED_STEP = 25;

	let feedShown = $state(FEED_STEP);

	const room = listening;
	const chart = $derived(room.chart);
	const span = $derived(room.window === 'today' ? 'today' : 'this week');
	/** Still reading, for the window chosen: today is in after the first round, the week after the last. */
	const filling = $derived(
		room.reading !== 'done' &&
			room.reading !== 'failed' &&
			(room.window === 'week' || !room.todayIn)
	);
	/** It couldn't start, so who plays what isn't known, and only the failure is shown. */
	const lost = $derived(room.reading === 'failed');
	const waiting = $derived(
		(room.reading === 'idle' || room.reading === 'lists' || room.reading === 'plays') &&
			!room.current.length
	);
	const feedList = $derived(room.current.slice(0, feedShown));

	const hours = new Intl.DateTimeFormat('en-US', { hour: 'numeric' });
	const days = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
	const dates = new Intl.DateTimeFormat('en-US', {
		weekday: 'long',
		month: 'short',
		day: 'numeric'
	});

	const hourName = (at: number) => {
		const h = new Date(at).getHours();
		return h === 0
			? 'midnight'
			: h === 12
				? 'noon'
				: hours.format(at).toLowerCase().replace(' ', '\u202f');
	};
	const describe = (b: Bucket) =>
		room.window === 'today'
			? `${hourName(b.at)} to ${hourName(b.at + 3_600_000)} · ${count(b.plays, 'listen')}`
			: `${dates.format(b.at)} · ${count(b.plays, 'listen')}`;
	const ticks = $derived(
		room.window === 'today'
			? room.buckets
					.map((b, at) => ({ at, h: new Date(b.at).getHours(), b }))
					.filter(({ h }) => h % 6 === 0)
					.map(({ at, b }) => ({ at, label: hourName(b.at) }))
			: room.buckets.map((b, at) => ({ at, label: at === 6 ? 'Today' : days.format(b.at) }))
	);

	/** Time listened, roughly: minutes under an hour, then hours. */
	const listened = (seconds: number) => {
		const minutes = Math.round(seconds / 60);
		if (minutes < 60) return { n: String(minutes), unit: minutes === 1 ? 'minute' : 'minutes' };
		const h = seconds / 3600;
		return { n: h < 10 ? h.toFixed(1) : Math.round(h).toLocaleString(), unit: 'hours' };
	};
	const time = $derived(listened(chart.seconds));

	function choose(id: Window) {
		room.window = id;
		feedShown = FEED_STEP;
	}

	onMount(() => {
		room.enter();
		const look = () => room.seen(document.visibilityState === 'visible');
		document.addEventListener('visibilitychange', look);
		return () => {
			document.removeEventListener('visibilitychange', look);
			room.leave();
		};
	});
</script>

{#snippet windows()}
	<div class="windows" role="group" aria-label="Which stretch of time">
		{#each WINDOWS as w (w.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={room.window === w.id}
				onclick={() => choose(w.id)}
			>
				{w.name}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet state()}
	<p class="state mono" data-state={room.stream} data-paused={!room.connected || undefined}>
		<i aria-hidden="true"></i>
		{#if room.reading === 'failed'}
			Couldn’t start
		{:else if room.stream === 'trouble'}
			Can’t reach Jetstream
		{:else if room.reading !== 'done'}
			Reading the week
		{:else if !room.connected}
			Paused while away
		{:else}
			Live
		{/if}
	</p>
{/snippet}

{#snippet shelf()}
	<section class="block card panel" aria-labelledby="shelf-title">
		<h3 id="shelf-title">Made here, on plyr.fm</h3>
		{#if room.shelf === null}
			<div class="bones" aria-hidden="true">
				{#each [0, 1, 2] as i (i)}
					<div class="bone-row">
						<i class="bone" data-shape="block" style:--bone-h="48px" style:--bone-w="48px"></i>
						<span>
							<i class="bone" style:--bone-w="70%"></i><i class="bone small" style:--bone-w="45%"
							></i>
						</span>
					</div>
				{/each}
			</div>
		{:else if room.shelf.length}
			<Shelf tracks={room.shelf} likes={room.likes} members={room.members ?? undefined} />
		{:else}
			<p class="small muted">
				Nobody in the cluster has put a track up on <a
					href="https://plyr.fm"
					target="_blank"
					rel="noopener noreferrer"
				>
					plyr.fm
				</a> yet, or not one that plays here.
			</p>
		{/if}
	</section>
{/snippet}

<div class="room-listening">
	<div class="main">
		{#if lost}
			<section class="card failed" role="alert">
				<p>{room.problem}</p>
				<button class="btn" data-size="small" type="button" onclick={() => room.retry()}>
					Try again
				</button>
			</section>
		{:else}
			<section class="block first" aria-labelledby="now-title">
				<h3 id="now-title">Playing now</h3>
				{#if room.reading === 'idle' || room.reading === 'lists'}
					<div class="now-bones" aria-hidden="true">
						{#each [0, 1] as i (i)}
							<i class="bone" data-shape="block" style:--bone-h="96px"></i>
						{/each}
					</div>
				{:else if room.now.length}
					<NowPlaying now={room.now} members={room.members ?? undefined} />
				{:else}
					<p class="small muted quiet">
						Nobody here is playing anything just now, as far as their scrobblers say. Not every
						scrobbler says: some only write a listen once it is over, and those turn up below.
					</p>
				{/if}
			</section>

			<div class="head">
				<h2 class="display window-title">{room.window === 'today' ? 'Today' : 'This week'}</h2>
				{#if !display.phone}{@render windows()}{/if}
			</div>
		{/if}

		{#if waiting}
			<div class="tiles" aria-hidden="true">
				{#each [3.5, 4.5, 4, 5] as w, i (i)}
					<div class="tile">
						<i class="bone small" style:--bone-w="{w}em"></i>
						<i class="bone figure" style:--bone-w="2.6em"></i>
					</div>
				{/each}
			</div>
			<p class="small muted" aria-live="polite">
				Reading what the cluster has played{room.progress > 0
					? `: ${Math.round(room.progress * 100)}%`
					: '…'}
			</p>
		{:else if !room.current.length}
			{#if !lost}
				<p class="quiet">
					{room.window === 'today'
						? 'Nothing played yet today. The day’s listening shows up here as it happens.'
						: 'Nothing played this week, as far as anyone’s records say.'}
				</p>
			{/if}
		{:else}
			<dl class="tiles">
				<div class="tile">
					<dt>Listens</dt>
					<dd class="display">{chart.plays.toLocaleString()}</dd>
				</div>
				<div class="tile">
					<dt>People listening</dt>
					<dd class="display">{chart.listeners.length.toLocaleString()}</dd>
				</div>
				<div class="tile">
					<dt>Artists</dt>
					<dd class="display">{chart.artistCount.toLocaleString()}</dd>
				</div>
				<div class="tile">
					<dt>Time listened</dt>
					<dd class="display">{time.n}</dd>
					<p class="small muted">
						{chart.unknownLength ? `${time.unit}, at least` : time.unit}
					</p>
				</div>
			</dl>
			{#if filling}
				<p class="small muted" aria-live="polite">
					Still reading back through the week: {Math.round(room.progress * 100)}%. The numbers grow
					as it goes.
				</p>
			{/if}

			<section class="block card panel" aria-labelledby="when-title">
				<h3 id="when-title">
					{room.window === 'today' ? 'Listens each hour' : 'Listens each day'}
				</h3>
				<Columns
					items={room.buckets}
					value={(b) => b.plays}
					{describe}
					label={room.window === 'today'
						? `Listens each hour since midnight, ${count(room.buckets.length, 'hour')}.`
						: 'Listens each day for the last seven days, today last.'}
					{ticks}
					height={150}
					unit="listens"
				/>
			</section>

			<section class="block card panel" aria-labelledby="tracks-title">
				<h3 id="tracks-title">Most played {span}</h3>
				<ChartList
					rows={chart.tracks}
					kind="track"
					members={room.members ?? undefined}
					label="Tracks played most {span}"
				/>
			</section>

			<div class="pair">
				<section class="block card panel" aria-labelledby="artists-title">
					<h3 id="artists-title">Artists</h3>
					<ChartList
						rows={chart.artists}
						kind="artist"
						members={room.members ?? undefined}
						first={8}
						label="Artists played most {span}"
					/>
				</section>
				<section class="block card panel" aria-labelledby="albums-title">
					<h3 id="albums-title">Albums</h3>
					<ChartList
						rows={chart.albums}
						kind="album"
						members={room.members ?? undefined}
						first={8}
						label="Albums played most {span}"
					/>
				</section>
			</div>
		{/if}

		{#if display.phone && !lost}{@render shelf()}{/if}

		<!-- After the music has taken its place, or the shelf would be near the screen from the start. -->
		{#if !lost && !waiting}<Films />{/if}

		{#if room.current.length}
			<section class="block card panel" aria-labelledby="feed-title">
				<h3 id="feed-title">As it happens</h3>
				<ol class="feed">
					{#each feedList as play (play.uri)}
						<li><Listen {play} members={room.members ?? undefined} /></li>
					{/each}
				</ol>
				{#if room.current.length > feedShown}
					<button
						class="btn more"
						data-size="small"
						type="button"
						onclick={() => (feedShown += FEED_STEP * 2)}
					>
						Show more ({(room.current.length - feedShown).toLocaleString()} left)
					</button>
				{/if}
			</section>
		{/if}
	</div>

	<aside class="side" {@attach fades}>
		{#if !display.phone}
			<section class="status" aria-live="polite">
				{@render state()}
				{#if room.reading === 'plays'}
					<div
						class="progress"
						role="progressbar"
						aria-label="Reading the week"
						aria-valuemin="0"
						aria-valuemax="100"
						aria-valuenow={Math.round(room.progress * 100)}
					>
						<i style:--done="{room.progress * 100}%"></i>
					</div>
				{/if}
				{#if room.accounts.length}
					<p class="small muted">
						{count(room.accounts.length, 'account')} in the cluster keep their listening on atproto.
						{#if room.missed}{count(room.missed, 'list')} of plays couldn’t be read.{/if}
					</p>
				{/if}
			</section>
		{/if}

		{#if chart.listeners.length}
			<section class="block card panel" aria-labelledby="most-title">
				<h3 id="most-title">Listening most {span}</h3>
				<ol class="most">
					{#each chart.listeners.slice(0, 8) as one (one.did)}
						<li>
							<Who
								did={one.did}
								handle={room.members?.get(one.did)?.handle ?? one.did}
								members={room.members ?? undefined}
								size={26}
							/>
							<span class="n mono" title={count(one.plays, 'listen')}>{one.plays}</span>
						</li>
					{/each}
				</ol>
			</section>
		{/if}

		{#if !display.phone && !lost}{@render shelf()}{/if}

		<p class="small muted about">
			Listens come from <a href="https://teal.fm" target="_blank" rel="noopener noreferrer">
				teal.fm
			</a>
			and
			<a href="https://rocksky.app" target="_blank" rel="noopener noreferrer">Rocksky</a>, as each
			person’s scrobbler writes them to their own account, for everyone in the
			<a href={resolve('/directory')}>Directory</a>. Your browser reads them from each account’s
			host, with help from microcosm’s Slingshot, and hears new ones on Jetstream. Links to Spotify
			and Apple Music come from the records themselves or from BridgeBeats; where neither knows, the
			link is a search. Films come from the diaries people keep on Cinebluster, and their titles
			from Wikidata. Nothing is kept here, and playing a track here doesn’t scrobble it.
			{#if account.status !== 'in'}
				Someone who asks apps not to show them to people who aren’t signed in is left out until you
				sign in.
			{/if}
		</p>
	</aside>
</div>

{#if display.phone}
	<DockTools label="Listening room tools">
		{#if !lost}{@render windows()}{/if}
		{@render state()}
	</DockTools>
{/if}

<style>
	.room-listening {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.main {
		display: grid;
		align-content: start;
		max-width: calc(var(--cell) * 20);
	}

	/* Beside the room: it stays in view down a long scroll, and scrolls by itself in a short window. */
	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 24px;
		align-content: start;
		max-height: calc(100dvh - var(--room-top) - var(--cell) - var(--player-space));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	@media (max-width: 760px) {
		.room-listening {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			position: static;
			max-height: none;
			overflow: visible;
			margin-top: var(--cell);
		}
	}

	.block {
		display: grid;
		gap: 14px;
		align-content: start;
		margin-top: var(--cell);
	}

	.block.first,
	.side .block {
		margin-top: 0;
	}

	.failed {
		display: grid;
		gap: 12px;
		justify-items: start;
		padding: 16px;
		margin-bottom: var(--cell);
		border-color: var(--danger-border);
	}

	.quiet {
		max-width: 60ch;
	}

	.now-bones {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 8), 1fr));
		gap: var(--u);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		align-items: center;
		justify-content: space-between;
		margin-top: calc(var(--cell) * 1.5);
		padding-top: var(--cell);
		border-top: 1px solid var(--border-subtle);
	}

	@media (max-width: 760px) {
		.head {
			margin-top: var(--cell);
			padding-top: calc(var(--cell) / 2);
		}
	}

	.window-title {
		font-size: 1.7rem;
		line-height: 1.1;
	}

	.windows {
		display: flex;
		gap: 6px;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 4), 1fr));
		gap: var(--u);
		margin: var(--cell) 0 12px;
	}

	.tile {
		display: grid;
		align-content: start;
		gap: 2px;
		padding: 14px 16px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.tile dt {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	.tile dd,
	.figure {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 9), 1fr));
		gap: 0 var(--cell);
	}

	.feed {
		display: grid;
	}

	.more {
		justify-self: start;
	}

	.bones {
		display: grid;
		gap: 12px;
	}

	.bone-row {
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr);
		gap: 12px;
		align-items: center;
	}

	.bone-row span {
		display: grid;
		gap: 6px;
	}

	/* Live, reading, or out of reach: the same dot and words as the Feed's. */
	.state {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: calc(0.92rem * var(--mono-scale));
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.state i {
		position: relative;
		flex: none;
		width: 9px;
		height: 9px;
		background: var(--text-faint);
		border-radius: 50%;
	}

	.state[data-state='live']:not([data-paused]) i {
		background: var(--status-live);
	}

	.state[data-state='live']:not([data-paused]) i::after {
		position: absolute;
		inset: 0;
		content: '';
		background: inherit;
		border-radius: 50%;
		opacity: 0;
		animation: pulse 2.4s var(--ease-soft) infinite;
	}

	.state[data-state='trouble'] i {
		background: var(--danger);
	}

	/* Moved and faded, not a shadow that grows, which would be painted again on every frame. */
	@keyframes pulse {
		0%,
		100% {
			opacity: 0.5;
		}
		50% {
			opacity: 0;
			transform: scale(2.2);
		}
	}

	:global(.dock-strip) .state {
		margin-left: auto;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
	}

	.status {
		display: grid;
		gap: 8px;
	}

	.progress {
		height: 4px;
		overflow: hidden;
		background: var(--border-subtle);
		border-radius: 2px;
	}

	.progress i {
		display: block;
		width: var(--done);
		height: 100%;
		background: var(--room);
		transition: width var(--motion-panel) var(--ease-soft);
	}

	.most {
		display: grid;
		gap: 4px;
	}

	.most li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
	}

	.most :global(.who) {
		min-width: 0;
		font-size: 0.92rem;
	}

	.most :global(.who .handle) {
		display: none;
	}

	.n {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}
</style>
