<!--
  Crossings: a game the Map's three communities play by talking across
  their borders. The consumer counts it from ordinary Bluesky activity
  (consumer/sql/003_crossings.sql), and this page shows the team totals,
  read from Supabase with the public key. Lab upvotes are counted here in
  the browser, because only members can see the Lab. docs/crossings.md has
  the rules and how a season is run.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { OPTOUT } from '#lib/atproto/config.ts';
	import {
		BORDERS,
		leaders,
		readBoard,
		share,
		sidesOf,
		TEAMS,
		type Board,
		type Bridge,
		type Team
	} from '#lib/crossings/board.ts';
	import Bridges from '#lib/crossings/Bridges.svelte';
	import { labPlanks } from '#lib/crossings/lab.ts';
	import { optout } from '#lib/crossings/optout.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { loadGround } from '#lib/directory/ground.ts';
	import { communityColor, loadDirectory, longDate } from '#lib/directory/load.ts';
	import type { Directory } from '#lib/directory/members.ts';
	import { fmt } from '#lib/map/format.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('map')!;
	const connection = __SUPABASE__;

	/** How often the board is read again while the page is open: the consumer counts once a minute. */
	const EVERY_MS = 2 * 60_000;

	let board = $state.raw<Board | null>(null);
	let failed = $state<string | null>(null);
	let reading = $state(!!connection);

	async function read() {
		if (!connection) return;
		try {
			board = await readBoard(connection);
			failed = null;
		} catch (e) {
			failed = e instanceof Error ? e.message : 'The board could not be read.';
			console.warn('Crossings board', e);
		} finally {
			reading = false;
		}
	}

	$effect(() => {
		void read();
		const timer = setInterval(read, EVERY_MS);
		const back = () => void read();
		window.addEventListener('focus', back);
		return () => {
			clearInterval(timer);
			window.removeEventListener('focus', back);
		};
	});

	$effect(() => {
		void optout.connect(account.session);
	});

	const directory = loadDirectory();
	const ground = loadGround();
	let dir = $state.raw<Directory | null>(null);
	directory.then((d) => (dir = d)).catch(() => {});

	const isTeam = (c: string | undefined): c is Team =>
		(TEAMS as readonly string[]).includes(c ?? '');
	const teams = $derived(
		new Map(dir?.members.flatMap((m) => (isTeam(m.community) ? [[m.did, m.community]] : [])) ?? [])
	);
	const teamOf = (did: string): Team | null => teams.get(did) ?? null;

	const season = $derived(board?.season ?? null);
	const me = $derived(account.status === 'in' ? account.did : null);
	const myTeam = $derived(me ? teamOf(me) : null);
	const onMap = $derived(!!me && !!dir?.members.some((m) => m.did === me));

	const lab = $derived(
		season && store.me
			? labPlanks(
					store.db.experiments,
					teamOf,
					season,
					optout.out && me ? new Set([me]) : new Set()
				)
			: null
	);

	const day = (at: number) =>
		new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
	const clock = (at: number) =>
		new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
	const percent = (p: number) => `${Math.round(p * 100)}%`;
	const thisWeek = (planks: number[]) => (season && season.week > 0 ? planks[season.week - 1] : 0);

	/** What follows a bridge's plank count, in words: its target and the pairs who laid it. */
	function plankWords(bridge: Bridge): string {
		const of = bridge.target
			? ` of ${fmt(bridge.target)} (${percent(Math.min(1, bridge.planks / bridge.target))})`
			: '';
		const pairs = bridge.pairs
			? ` ${fmt(bridge.pairs)} ${bridge.pairs === 1 ? 'pair has' : 'pairs have'} crossed, ${fmt(bridge.fresh)} of them new to each other.`
			: '';
		return `${bridge.planks === 1 ? 'plank' : 'planks'}${of}.${pairs}`;
	}
</script>

<RoomShell {room} title="Crossings">
	<div class="crossings">
		<section class="lead">
			<h2 class="display">Crossings</h2>
			<p>
				A game the three communities on the Map play by talking to each other. When two people from
				different communities reply back and forth, or start following each other, they lay planks
				on the bridge between their communities. It's counted from ordinary Bluesky activity, so you
				take part without doing anything here.
			</p>

			{#if !connection}
				<p class="notice">
					This copy of the site isn't connected to the counter, so there are no totals to show.
				</p>
			{:else if reading}
				<p class="small muted" role="status">Reading the board…</p>
			{:else if failed && !board}
				<p class="notice" role="alert">
					{failed} Try again in a minute.
					<button class="btn" data-size="small" type="button" onclick={read}>Try again</button>
				</p>
			{:else if board && !season}
				<p class="notice">No season has been announced yet.</p>
			{:else if season}
				<p class="status">
					<strong>{season.name}</strong>
					{#if season.state === 'upcoming'}
						starts on {day(season.startsAt)} and runs for {season.weeks}
						{season.weeks === 1 ? 'week' : 'weeks'}.
					{:else if season.state === 'on'}
						is on: week {season.week} of {season.weeks}, ending on {day(season.endsAt)}.
					{:else}
						ended on {day(season.endsAt)}.
					{/if}
				</p>
				<p class="small muted">
					{#if season.through}Counted up to {clock(season.through)}.{/if}
					{#if board && !board.fresh}
						The counter hasn't checked in for a few minutes, so these numbers may be behind.
					{/if}
				</p>
			{/if}
		</section>

		<section class="map card" aria-labelledby="bridges-title">
			<h3 id="bridges-title" class="sr-only">The bridges</h3>
			{#await Promise.all([ground, directory])}
				<div class="ground-wait"></div>
			{:then [g, d]}
				{#if g}
					<Bridges ground={g} directory={d} bridges={season?.bridges ?? null} mine={myTeam} />
				{/if}
			{:catch}
				<p class="small muted">The map didn't load, so the bridges are listed below only.</p>
			{/await}
		</section>

		{#if season}
			<section aria-labelledby="built-title">
				<h3 id="built-title">Bridges</h3>
				<ul class="list">
					{#each season.bridges as bridge (bridge.border)}
						<li class="card bridge">
							<span class="pair">
								{#each sidesOf(bridge.border) as team (team)}
									<span class="letter" style:--c={dir ? communityColor(dir, team) : undefined}>
										{team}
									</span>
								{/each}
							</span>
							<div>
								<p>
									<strong class="mono">{fmt(bridge.planks)}</strong>
									{plankWords(bridge)}
								</p>
								{#if bridge.target}
									<div class="meter" aria-hidden="true">
										<i style:width={percent(Math.min(1, bridge.planks / bridge.target))}></i>
									</div>
								{/if}
								{#if season.state === 'on'}
									<p class="small muted">This week so far: {fmt(thisWeek(bridge.weeks))}.</p>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			</section>

			{#if season.turnout.length}
				<section aria-labelledby="turnout-title">
					<h3 id="turnout-title">Weekly turnout</h3>
					<p class="small muted">
						The share of each team that made at least one crossing that week. The highest share wins
						the week, so a small team can beat a big one.
					</p>
					<div class="card table">
						<table>
							<thead>
								<tr>
									<th scope="col">Week</th>
									{#each TEAMS as team (team)}
										<th scope="col">
											{team} <span class="muted">({fmt(season.teams[team])})</span>
										</th>
									{/each}
									<th scope="col">Won by</th>
								</tr>
							</thead>
							<tbody>
								{#each season.turnout as row (row.week)}
									{const won = $derived(leaders(row.crossed, season.teams))}
									<tr>
										<th scope="row">
											{row.week}
											{#if season.state === 'on' && row.week === season.week}
												<span class="muted">(so far)</span>
											{/if}
										</th>
										{#each TEAMS as team (team)}
											<td>
												<span class="mono">
													{percent(share(row.crossed[team], season.teams[team]))}
												</span>
												<span class="small muted">{fmt(row.crossed[team])}</span>
											</td>
										{/each}
										<td>{won.length ? won.join(' and ') : 'nobody yet'}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}

			{#if lab}
				<section aria-labelledby="lab-title">
					<h3 id="lab-title">From the Lab</h3>
					<p>
						{#each BORDERS as border, i (border)}
							{sidesOf(border).join(' and ')}:
							<strong class="mono">{fmt(lab.planks[border])}</strong>{i < 2 ? ', ' : '.'}
						{/each}
					</p>
					<p class="small muted">
						One plank for each upvote on a <a href={resolve('/lab')}>Lab</a> entry posted this season,
						from someone on another team than its maker. Only members can see the Lab, so your browser
						counts these, and they aren't in the bridge totals above.
					</p>
				</section>
			{/if}
		{/if}

		<section aria-labelledby="you-title">
			<h3 id="you-title">You</h3>
			{#if account.status !== 'in'}
				<p>Sign in to see which team you're on, or to opt out.</p>
			{:else}
				<p>
					{#if myTeam}
						You're on team <strong>{myTeam}</strong>.
					{:else if onMap}
						The saved map has no community for you, so you aren't on a team this season.
					{:else if dir}
						You aren't on the map saved on {longDate(dir.gathered)}, so you aren't on a team this
						season. Teams are only redrawn when the map is.
					{/if}
				</p>

				{#if optout.status === 'read'}
					{#if optout.out}
						<p>
							You've opted out{optout.since ? ` since ${day(optout.since)}` : ''}. Nothing you do is
							counted. If you opt back in, what you do from then on counts; what happened while you
							were out stays uncounted.
						</p>
					{:else}
						<p class="small muted">
							Opting out takes you out of the counts: nothing you do is counted, and any planks you
							already laid are taken away. It works by putting a small record ({OPTOUT}) in your own
							account, which the counter looks for. Like everything in your account, anyone can see
							it.
						</p>
					{/if}
					<div class="row">
						<button
							class="btn"
							data-size="small"
							type="button"
							disabled={optout.busy || account.busy}
							onclick={() => optout.set(!optout.out)}
						>
							{#if optout.busy}
								{optout.out ? 'Opting back in…' : 'Opting out…'}
							{:else if account.optingOut === 'no'}
								Allow at {account.server ?? 'your server'} and {optout.out
									? 'opt back in'
									: 'opt out'}
							{:else}
								{optout.out ? 'Opt back in' : 'Opt out of Crossings'}
							{/if}
						</button>
					</div>
					{#if account.optingOut === 'no'}
						<p class="small muted">
							Your server will ask you first to let this site make and delete records of that one
							kind.
						</p>
					{/if}
					{#if optout.failed}
						<p class="small" role="alert">That didn't go through. Try again in a moment.</p>
					{/if}
				{:else if optout.status === 'reading'}
					<p class="small muted" role="status">Checking whether you've opted out…</p>
				{:else if optout.status === 'error'}
					<p class="small" role="alert">
						Your server didn't say whether you've opted out, so the button is hidden for now.
					</p>
				{/if}
			{/if}
		</section>

		<section class="rules" aria-labelledby="rules-title">
			<h3 id="rules-title">Rules</h3>
			<p>
				The teams are the Map's three communities, A, B and C, as the graph saved on
				{dir ? longDate(dir.gathered) : 'its last reading'} drew them. They stay the same all season.
			</p>
			<h4>What lays planks</h4>
			<ul>
				<li>
					A reply exchange: you reply to someone on another team, and they reply to you, within
					seven days of each other.
				</li>
				<li>A mutual follow across a border, made during the season.</li>
				<li>Upvotes in the Lab from other teams, as above.</li>
			</ul>
			<p>
				A pair of people counts once a season. A pair who weren't mutuals when the season began lay
				two planks; a pair who already were lay one.
			</p>
			<h4>What doesn't</h4>
			<p>
				Likes, reposts, quotes and one-way follows, anything within your own team, and anyone who
				isn't on a team. Members who joined after the map was saved aren't on a team until it's
				saved again.
			</p>
			<h4>What's shown</h4>
			<p>
				Team totals only. To count each pair once, the counter keeps who crossed with whom in a
				table the public key can't read, and this page is built from totals that name nobody.
				Everything it counts was already public on Bluesky.
			</p>
		</section>
	</div>
</RoomShell>

<style>
	.crossings {
		display: grid;
		gap: var(--cell);
		max-width: calc(var(--cell) * 20);
	}

	section {
		display: grid;
		gap: 10px;
		align-content: start;
	}

	h2 {
		font-size: 1.5rem;
	}

	h3 {
		font-size: 1.1rem;
	}

	h4 {
		margin-top: 6px;
		font-size: 1rem;
	}

	.status strong {
		font-weight: 650;
	}

	.map {
		padding: 16px;
	}

	.ground-wait {
		aspect-ratio: 1000 / 623;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.bridge {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 14px;
		align-items: start;
		padding: 14px 16px;
	}

	.bridge > div {
		display: grid;
		gap: 6px;
	}

	.pair {
		display: flex;
		gap: 2px;
	}

	.letter {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 2px solid var(--c, var(--text-tertiary));
		font-weight: 700;
		font-size: 0.9rem;
	}

	.meter {
		height: 8px;
		border-radius: 4px;
		background: var(--bg-tertiary);
		overflow: hidden;
	}

	.meter i {
		display: block;
		height: 100%;
		border-radius: 4px;
		background: var(--text-primary);
	}

	.table {
		overflow-x: auto;
		padding: 4px 0;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}

	th,
	td {
		padding: 8px 14px;
		text-align: left;
		white-space: nowrap;
	}

	thead th {
		font-weight: 600;
		border-bottom: 1px solid var(--grid-line);
	}

	tbody tr + tr :is(th, td) {
		border-top: 1px solid var(--grid-line);
	}

	td .small {
		margin-left: 6px;
	}

	.rules ul {
		display: grid;
		gap: 6px;
		padding-left: 1.2em;
		list-style: disc;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
