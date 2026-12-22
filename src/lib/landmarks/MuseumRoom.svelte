<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { count, hostOf, timeAgo } from '#lib/data/text.ts';
	import { webLink } from '#lib/feed/richtext.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { loadMembers, type Members } from './directory.ts';
	import { fmt, monthName, monthShort, profileLink, recordLink, shortDate } from './format.ts';
	import Frame from './Frame.svelte';
	import type { Live } from './live.ts';
	import {
		allPieces,
		galleries,
		galleryKey,
		hangingUri,
		oeuvres,
		quotedUri,
		shownUri,
		type Gallery,
		type Hung,
		type MuseumFile
	} from './museum.ts';
	import PostCard from './PostCard.svelte';
	import { wantPosts } from './posts.svelte.ts';
	import RoomBones from './RoomBones.svelte';
	import Wall from './Wall.svelte';
	import Who from './Who.svelte';
	import { keys as shortcuts } from '#lib/keys/keys.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	/**
	 * Norvid's museum. What is open is in the address: nothing (the plan of
	 * both wings), `?gallery=` (a month's wall), `?piece=` (one piece on its
	 * plinth) or `?artist=` (everything by one person). From a piece, the
	 * arrow keys walk to the next and the last; "Walk on" moves by itself.
	 */
	let { file }: { file: Live<MuseumFile> } = $props();

	let members = $state<Members>();
	loadMembers().then(
		(m) => (members = m),
		() => {}
	);

	const pieces = $derived(allPieces(file));
	const at = $derived(new Map(pieces.map((p, i) => [p.r, i])));
	const halls = $derived(galleries(pieces));
	const artists = $derived(oeuvres(file, pieces));
	const wingOf = (n: number) => file.wings.find((w) => w.n === n)!;

	const query = $derived(page.url.searchParams);
	const pieceKey = $derived(query.get('piece'));
	const index = $derived(pieceKey ? (at.get(pieceKey) ?? -1) : -1);
	const piece = $derived(index >= 0 ? pieces[index] : undefined);
	const galleryAsked = $derived(query.get('gallery'));
	const gallery = $derived(
		piece
			? halls.find((g) => g.wing === piece.wing && g.month === piece.room)
			: halls.find((g) => galleryKey(g) === galleryAsked)
	);
	const artistAsked = $derived(query.get('artist'));
	const oeuvre = $derived(
		artistAsked ? artists.find((o) => o.did === artistAsked || o.handle === artistAsked) : undefined
	);
	const view = $derived(
		pieceKey ? 'piece' : artistAsked ? 'artist' : galleryAsked ? 'gallery' : 'front'
	);

	const last = $derived(pieces.at(-1));
	const shownArtists = $derived(artists.length);

	// ─── The piece on its plinth ───

	const prev = $derived(index > 0 ? pieces[index - 1] : undefined);
	const next = $derived(index >= 0 && index < pieces.length - 1 ? pieces[index + 1] : undefined);
	const artist = $derived(piece?.a === undefined ? null : file.artists[piece.a]);
	/** The address of a piece that is a link. */
	const out = $derived(piece?.x ? webLink(piece.x) : null);
	const theirs = $derived(piece && artist ? artists.find((o) => o.did === artist[0]) : undefined);
	const alsoBy = $derived.by(() => {
		if (!piece || !theirs) return [];
		const others = theirs.pieces.filter((p) => p.r !== piece.r);
		// The ones hung nearest this one.
		return others
			.map((p) => ({ p, d: Math.abs(p.t - piece.t) }))
			.sort((a, b) => a.d - b.d)
			.slice(0, 4)
			.map((x) => x.p)
			.sort((a, b) => a.t - b.t);
	});

	$effect(() => {
		// The neighbours too, so the next step shows at once.
		const near = [piece, prev, next, ...alsoBy].filter((p): p is Hung => !!p);
		wantPosts(near.filter((p) => !hiddenArtist(p)).map((p) => shownUri(file, p)));
		if (artist) wantProfiles([artist[0]]);
	});

	const hiddenArtist = (p: Hung) => p.a !== undefined && file.artists[p.a][1] === null;
	const go = (p: Hung | undefined, replace = true) =>
		p && goto(`?piece=${p.r}`, { replace, reset: false });

	function wander() {
		if (!pieces.length) return;
		let i = index;
		while (pieces.length > 1 && i === index) i = Math.floor(Math.random() * pieces.length);
		go(pieces[i], false);
	}

	// Looking at a piece, the arrows walk on: the site's shortcuts leave them alone (src/lib/keys).
	$effect(() => {
		if (view === 'piece') return shortcuts.claim('museum');
	});

	function keys(event: KeyboardEvent) {
		if (view !== 'piece' || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest('input, textarea, select, [contenteditable], [role="slider"]')) return;
		if (event.key === 'ArrowRight' && next) {
			event.preventDefault();
			go(next);
		} else if (event.key === 'ArrowLeft' && prev) {
			event.preventDefault();
			go(prev);
		}
	}

	let walking = $state(false);
	const STEP_MS = 9000;
	$effect(() => {
		if (!walking || view !== 'piece') return;
		if (!next) {
			walking = false;
			return;
		}
		const target = next;
		// A step due while the tab is hidden is skipped, and tried again at the next.
		const timer = setInterval(() => {
			if (!document.hidden) go(target);
		}, STEP_MS);
		return () => clearInterval(timer);
	});

	const kinds: Record<string, string> = {
		'app.bsky.feed.generator': 'feed',
		'app.bsky.graph.list': 'list',
		'app.bsky.graph.starterpack': 'starter pack'
	};

	// ─── The front ───

	let filter = $state('');
	let allArtists = $state(false);
	const FIRST_ARTISTS = 36;
	const filtered = $derived.by(() => {
		const q = filter.trim().toLowerCase().replace(/^@/, '');
		return q ? artists.filter((o) => o.handle.toLowerCase().includes(q)) : artists;
	});
	const listedArtists = $derived(
		allArtists || filter ? filtered : filtered.slice(0, FIRST_ARTISTS)
	);
	const newest = $derived(pieces.slice(-6).reverse());

	const wingDates = (n: number) => {
		const list = pieces.filter((p) => p.wing === n);
		const first = list[0];
		const end = list.at(-1);
		return first && end
			? `${shortDate(first.t * 1000)} to ${n === file.wings.at(-1)?.n ? 'now' : shortDate(end.t * 1000)}`
			: '';
	};
	const wingName = (n: number) => (n === 1 ? 'The first thread' : 'Thread 2.0');
	const threadLink = (n: number) =>
		client.link(`https://bsky.app/profile/${file.curator}/post/${wingOf(n).root}`);

	const galleryIndex = $derived(gallery ? halls.indexOf(gallery) : -1);
	const galleryTitle = (g: Gallery) => `${monthName(g.month)}, wing ${g.wing}`;
</script>

<svelte:window onkeydown={keys} />

{#snippet plan(compact: boolean)}
	<div class={['plan', { compact }]}>
		{#each file.wings as wing (wing.n)}
			{const rooms = $derived(halls.filter((g) => g.wing === wing.n))}
			<div class="wing">
				<p class="wing-name">
					{#if compact}
						<span class="mono">Wing {wing.n}</span>
					{:else}
						<strong>Wing {wing.n}: {wingName(wing.n)}</strong>
						<span class="mono muted">
							{count(wing.pieces.length, 'piece')} · {wingDates(wing.n)}
						</span>
					{/if}
				</p>
				<ol class="rooms" {@attach fades}>
					{#each rooms as room (galleryKey(room))}
						{const here = $derived(!!gallery && galleryKey(gallery) === galleryKey(room))}
						<li style:--n={room.pieces.length}>
							<a
								class={['hall', { here }]}
								href="?gallery={galleryKey(room)}"
								aria-current={here ? 'location' : undefined}
								title="{monthName(room.month)}: {count(room.pieces.length, 'piece')} by {count(
									room.artists,
									'artist'
								)}"
							>
								<span class="month display">{monthShort(room.month)}</span>
								{#if !compact}
									<span class="mono tally">{fmt(room.pieces.length)}</span>
								{/if}
								<span class="sr-only">
									{monthName(room.month)}, {count(room.pieces.length, 'piece')}
								</span>
							</a>
						</li>
					{/each}
				</ol>
			</div>
		{/each}
	</div>
{/snippet}

{#if view === 'front'}
	<section class="intro">
		<div class="prose">
			<p class="lede">
				Since February 2026, <a href={profileLink(file.curator)} rel="noopener noreferrer">
					Norvid
				</a> has kept a Bluesky thread of the simcluster’s art projects: one reply for each piece, quoting
				the post it was shared in. When the first thread got too long to open on a phone, he closed it
				with a summary and started a second. Here the two threads are hung as a museum, each thread a
				wing and each month a gallery.
			</p>
			<p class="small muted">
				{count(pieces.length, 'piece')} by {count(shownArtists, 'artist')}.
				{#if last}Last hung {timeAgo(last.t * 1000, clock.now)}.{/if}
			</p>
		</div>
		<div class="doors">
			{#if pieces[0]}
				<a class="btn" data-kind="primary" href="?piece={pieces[0].r}">Start at the first piece</a>
			{/if}
			<button class="btn" type="button" onclick={wander}>Wander to any piece</button>
		</div>
	</section>

	<section class="block" aria-labelledby="plan-title">
		<h3 id="plan-title">The plan: pick a gallery</h3>
		{@render plan(false)}
	</section>

	<section class="block" aria-labelledby="newest-title">
		<h3 id="newest-title">Just hung</h3>
		<Wall {file} pieces={newest} />
	</section>

	<section class="block" aria-labelledby="artists-title">
		<div class="head">
			<h3 id="artists-title">The artists, most pieces first</h3>
			<label class="find">
				<span class="sr-only">Find an artist</span>
				<input class="field" type="search" placeholder="Find an artist" bind:value={filter} />
			</label>
		</div>
		<ul class="artists">
			{#each listedArtists as o (o.did)}
				<li>
					<a href="?artist={encodeURIComponent(o.did)}">
						<span class="handle">@{o.handle}</span>
						<span class="mono">{o.pieces.length}</span>
					</a>
				</li>
			{:else}
				<li class="muted">Nobody by that name.</li>
			{/each}
		</ul>
		{#if !filter && filtered.length > FIRST_ARTISTS}
			<button
				class="btn"
				data-size="small"
				type="button"
				onclick={() => (allArtists = !allArtists)}
			>
				{allArtists ? 'Show fewer' : `Show all ${filtered.length}`}
			</button>
		{/if}
		{#if file.artists.some((a) => a[1] === null)}
			<p class="small muted">
				A few artists ask apps not to show their accounts to people who are signed out. Their pieces
				hang as blank frames with a link, and they are not listed.
			</p>
		{/if}
	</section>

	<section class="block card panel about" aria-labelledby="about-title">
		<h3 id="about-title">The museum elsewhere</h3>
		<ul class="prose links">
			<li>
				The threads on Bluesky: <a href={threadLink(1)} rel="noopener noreferrer">the first</a> and
				<a href={threadLink(2)} rel="noopener noreferrer">2.0</a>.
			</li>
			<li>
				Norvid’s guided tours, which walk through the threads in order, are on his Substack,
				<a href="https://norvidstudies.substack.com" rel="noopener noreferrer">
					norvidstudies.substack.com
				</a>.
			</li>
			<li>
				<a href="https://museum.bskyshelf.space" rel="noopener noreferrer">
					museum.bskyshelf.space
				</a>, a gallery of the first thread by
				<a href={profileLink('abeliansoup.bsky.social')} rel="noopener noreferrer">abeliansoup</a>.
			</li>
		</ul>
		<p class="small muted">
			The threads’ shape is from {shortDate(file.gathered)}{file.live
				? ', with what Norvid has hung since read from Bluesky just now'
				: ''}. The pieces themselves are read from Bluesky as you look at them, so a post its author
			deletes is gone from here too.
		</p>
	</section>
{:else}
	<nav class="where" aria-label="The museum’s galleries">
		{@render plan(true)}
	</nav>

	{#if view === 'piece' && piece}
		{const quoted = $derived(quotedUri(file, piece))}
		<section class="plinth" aria-labelledby="piece-title">
			<div class="work">
				{#if artist && artist[1] === null}
					<p class="muted">
						Its maker asks apps not to show their account to people who are signed out, and nobody
						signs in here.
						{#if quoted && recordLink(quoted)}<a
								href={recordLink(quoted)}
								rel="noopener noreferrer"
							>
								Open it on Bluesky
							</a>{/if}
					</p>
				{:else if quoted && piece.k}
					<div class="other card">
						<p>A Bluesky {kinds[piece.k] ?? 'record'} by @{artist?.[1]}.</p>
						{#if recordLink(quoted)}
							<a class="btn" href={recordLink(quoted)} rel="noopener noreferrer">
								Open it on Bluesky
							</a>
						{/if}
					</div>
				{:else if quoted}
					{#key quoted}
						<PostCard uri={quoted} handle={artist?.[1] ?? ''} {members} big />
					{/key}
				{:else if out}
					<a class="other card out" href={out} rel="noopener noreferrer nofollow">
						<span class="mono host">{hostOf(out)}</span>
						<strong>Visit the piece</strong>
					</a>
				{:else}
					{#key piece.r}
						<PostCard uri={hangingUri(file, piece)} {members} big />
					{/key}
				{/if}
			</div>

			<aside class="label card">
				<p class="mono kicker">
					Wing {piece.wing} · No. {piece.no} of {fmt(wingOf(piece.wing).pieces.length)}
				</p>
				<h2 id="piece-title" class="sr-only">
					Piece {piece.no}{artist?.[1] ? ` by @${artist[1]}` : ''}
				</h2>
				{#if artist?.[1]}
					<div class="maker">
						<Who did={artist[0]} handle={artist[1]} {members} size={40} line={false} />
						{#if theirs && theirs.pieces.length > 1}
							<a class="small" href="?artist={encodeURIComponent(artist[0])}">
								All {theirs.pieces.length} of their pieces
							</a>
						{:else}
							<span class="small muted">Their only piece here</span>
						{/if}
					</div>
				{:else if out}
					<p class="maker-plain">A link to {hostOf(out)}</p>
				{:else}
					<p class="maker-plain">From Norvid’s thread</p>
				{/if}
				<p class="small">
					Hung {shortDate(piece.t * 1000)} in the
					<a href="?gallery={galleryKey({ wing: piece.wing, month: piece.room })}">
						{monthName(piece.room)} gallery
					</a>.
				</p>
				{#if piece.c}
					<figure class="note">
						<blockquote>{piece.c}</blockquote>
						<figcaption class="small muted">Norvid’s note</figcaption>
					</figure>
				{/if}
				<div class="steps">
					{#if prev}
						<a
							class="btn"
							href="?piece={prev.r}"
							data-sveltekit-replacestate
							data-sveltekit-reset="false"
							aria-keyshortcuts="ArrowLeft"
						>
							← Previous
						</a>
					{/if}
					{#if next}
						<a
							class="btn"
							href="?piece={next.r}"
							data-sveltekit-replacestate
							data-sveltekit-reset="false"
							aria-keyshortcuts="ArrowRight"
						>
							Next →
						</a>
					{/if}
				</div>
				<div class="steps">
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={walking}
						disabled={!next}
						onclick={() => (walking = !walking)}
					>
						{walking ? 'Stop walking' : 'Walk on by itself'}
					</button>
					<button class="btn" data-size="small" type="button" onclick={wander}>Wander</button>
				</div>
				<p class="small muted">
					The arrow keys step through the museum.
					<a href={recordLink(hangingUri(file, piece))} rel="noopener noreferrer">
						Where it hangs in the thread
					</a>
				</p>
			</aside>
		</section>

		{#if alsoBy.length}
			<section class="block" aria-labelledby="also-title">
				<h3 id="also-title">Also by @{artist?.[1]}</h3>
				<ul class="also">
					{#each alsoBy as other (other.r)}
						<li><Frame {file} piece={other} /></li>
					{/each}
				</ul>
			</section>
		{/if}
	{:else if view === 'gallery' && gallery}
		<section class="block" aria-labelledby="gallery-title">
			<div class="head">
				<div>
					<h2 id="gallery-title" class="display">{galleryTitle(gallery)}</h2>
					<p class="small muted">
						{count(gallery.pieces.length, 'piece')} by {count(gallery.artists, 'artist')}, Nos. {gallery
							.pieces[0].no} to {gallery.pieces.at(-1)?.no} of {wingName(
							gallery.wing
						).toLowerCase()}.
					</p>
				</div>
				<div class="steps">
					<a class="btn" data-kind="primary" href="?piece={gallery.pieces[0].r}">Walk through it</a>
					{#if halls[galleryIndex - 1]}
						<a
							class="btn"
							href="?gallery={galleryKey(halls[galleryIndex - 1])}"
							data-sveltekit-replacestate
						>
							← {monthShort(halls[galleryIndex - 1].month)}
						</a>
					{/if}
					{#if halls[galleryIndex + 1]}
						<a
							class="btn"
							href="?gallery={galleryKey(halls[galleryIndex + 1])}"
							data-sveltekit-replacestate
						>
							{monthShort(halls[galleryIndex + 1].month)} →
						</a>
					{/if}
				</div>
			</div>
			{#key galleryKey(gallery)}
				<Wall {file} pieces={gallery.pieces} />
			{/key}
		</section>
	{:else if view === 'artist' && oeuvre}
		<section class="block" aria-labelledby="artist-title">
			<div class="head">
				<div class="maker big">
					<Who did={oeuvre.did} handle={oeuvre.handle} {members} size={56} line={false} />
				</div>
				<p class="small muted" id="artist-title">
					{count(oeuvre.pieces.length, 'piece')} in the museum, hung from {shortDate(
						oeuvre.pieces[0].t * 1000
					)}{oeuvre.pieces.length > 1 ? ` to ${shortDate(oeuvre.pieces.at(-1)!.t * 1000)}` : ''}.
				</p>
			</div>
			{#key oeuvre.did}
				<Wall {file} pieces={oeuvre.pieces} label={(p) => `${p.wing}·${p.no}`} />
			{/key}
		</section>
	{:else if file.live === null}
		<!-- What is asked for may be newer than the file: the top-up says. -->
		<Skeleton label="Reading what was hung since…">
			{#snippet bones()}<RoomBones />{/snippet}
			{#snippet children()}{/snippet}
		</Skeleton>
	{:else}
		<section class="block">
			<h2 class="display">Nothing hangs there</h2>
			<p class="muted">
				{#if view === 'artist'}
					There is nobody by that name in the museum, or they ask not to be shown here.
				{:else}
					That piece or gallery is not in the museum as it was last read.
				{/if}
				<a href="?">Back to the plan</a>
			</p>
		</section>
	{/if}
{/if}

<style>
	.intro {
		display: grid;
		gap: 20px;
	}

	.prose {
		display: grid;
		gap: 10px;
		max-width: 68ch;
	}

	.lede {
		font-size: 1.08rem;
	}

	.doors,
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--u);
	}

	.block {
		display: grid;
		gap: 14px;
		align-content: start;
		margin-top: var(--cell);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		align-items: end;
		justify-content: space-between;
	}

	h2 {
		font-size: 1.6rem;
		overflow-wrap: anywhere;
	}

	/* ─── The plan ─── */

	.plan {
		display: grid;
		gap: 20px;
	}

	.plan.compact {
		gap: 6px;
	}

	.wing {
		display: grid;
		gap: 8px;
	}

	.compact .wing {
		grid-template-columns: 7ch minmax(0, 1fr);
		align-items: center;
		gap: 8px;
	}

	.wing-name {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		align-items: baseline;
	}

	.wing-name .mono {
		font-size: calc(0.86rem * var(--mono-scale));
	}

	.compact .wing-name .mono {
		color: var(--text-tertiary);
	}

	/* Rooms side by side, sharing walls, each as wide as it is full, with a doorway into the next. */
	.rooms {
		display: flex;
		flex-wrap: wrap;
		padding-left: 2px;
	}

	.rooms li {
		flex: var(--n) 1 0;
		min-width: calc(var(--cell) * 2);
		margin: 0 0 -2px -2px;
	}

	.compact .rooms {
		flex-wrap: nowrap;
		overflow-x: auto;
		padding-bottom: 2px;
	}

	.compact .rooms li {
		min-width: calc(var(--cell) * 1.25);
	}

	.hall {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		height: calc(var(--cell) * 2.5);
		padding: 8px 10px;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: 2px solid var(--border-strong);
	}

	.compact .hall {
		height: 34px;
		padding: 4px 8px;
		justify-content: center;
	}

	.rooms li + li .hall::before {
		content: '';
		position: absolute;
		top: 30%;
		left: -2px;
		width: 2px;
		height: 40%;
		background: var(--bg-elevated);
	}

	.hall:hover {
		background: color-mix(in srgb, var(--room) 10%, var(--bg-elevated));
	}

	.hall.here {
		background: var(--room);
		color: var(--on-room);
	}

	.hall.here::before {
		background: var(--room) !important;
	}

	.month {
		font-size: 1.05rem;
		line-height: 1;
	}

	.compact .month {
		font-size: 0.86rem;
	}

	.tally {
		font-size: calc(0.84rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.where {
		margin-bottom: var(--cell);
	}

	/* ─── Artists ─── */

	.find .field {
		width: min(100%, calc(var(--cell) * 7));
	}

	.artists {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.artists a {
		display: inline-flex;
		gap: 8px;
		align-items: baseline;
		padding: 6px 10px;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.artists a:hover {
		border-color: var(--room);
	}

	.artists .handle {
		font-size: 0.9rem;
		font-weight: 600;
	}

	.artists .mono {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.links {
		list-style: disc;
		padding-left: 1.2em;
	}

	/* ─── The plinth ─── */

	.plinth {
		display: grid;
		grid-template-columns: minmax(0, 7fr) minmax(0, 4fr);
		gap: 24px var(--cell);
		align-items: start;
	}

	.work {
		min-width: 0;
	}

	.label {
		position: sticky;
		top: calc(var(--room-top) + 16px);
		display: grid;
		gap: 14px;
		padding: 20px;
		border-top: 4px solid var(--room);
	}

	.kicker {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.note {
		display: grid;
		gap: 4px;
		padding-left: 12px;
		border-left: 2px solid var(--room);
	}

	blockquote {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.maker-plain {
		font-weight: 650;
	}

	.maker {
		display: grid;
		gap: 8px;
		justify-items: start;
		min-width: 0;
	}

	.other {
		display: grid;
		gap: 12px;
		justify-items: start;
		padding: 24px;
	}

	.out {
		color: var(--text-primary);
		text-decoration: none;
	}

	.out strong {
		font-size: 1.2rem;
	}

	.host {
		color: var(--text-tertiary);
	}

	.also {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 16px;
	}

	@media (max-width: 900px) {
		.plinth {
			grid-template-columns: minmax(0, 1fr);
		}

		.label {
			position: static;
		}
	}
</style>
