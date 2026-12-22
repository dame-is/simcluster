<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { gate, isAdmin as admin } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { GRAIN } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { spaceless } from '#lib/atproto/spaceless.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { count } from '#lib/data/text.ts';
	import type { Author, Veil } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { snippet } from '#lib/notifications/notes.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import MediaCover from '#lib/labels/Cover.svelte';
	import { coverFor, warningNames, type Cover } from '#lib/labels/labels.ts';
	import LeftOut from '#lib/labels/LeftOut.svelte';
	import { graphemes, type Album, type Comment } from '#lib/photos/album.ts';
	import { COMMENT_CHARS, commentProblem, MAX_PHOTOS } from '#lib/photos/draft.ts';
	import AlbumForm from '#lib/photos/AlbumForm.svelte';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import Picture from '#lib/photos/Picture.svelte';
	import { fitFor, rowsFor, shapeOf } from '#lib/photos/rows.ts';
	import { pileFor } from '#lib/photos/stack.ts';
	import Viewer from '#lib/photos/Viewer.svelte';
	import { REPO_URL } from '#lib/site.ts';
	import { roomById } from '#lib/rooms.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fold, fresh, moved } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	/**
	 * Photos, for the group's members: albums of photos, with favourites and
	 * comments. The albums are Grain's galleries (https://grain.social), kept
	 * in the group's members-only pool there, so an album made here shows on
	 * Grain once the group has connected it, and one made on Grain shows
	 * here. Only members can read the pool: the group's host decides that,
	 * not this page, which shows what the pool hands back and says why when
	 * it hands back nothing.
	 *
	 * The room asks for its own permission the first time a member comes in
	 * (src/lib/atproto/account.svelte.ts, `allowPhotos`), as the
	 * notifications do, so signing in doesn't ask everyone for it.
	 *
	 * The list shows each album as a pile of prints (src/lib/photos/stack.ts).
	 * `?album=<repo/rkey>` in the address opens one album, so it can be
	 * linked to: its title, large, then its photos whole, in rows across the
	 * room (src/lib/photos/rows.ts), then the talk about it. Beside your own
	 * album are adding photos to it, which only its creator can do
	 * (src/lib/photos/album.ts), and deleting it.
	 */

	const room = roomById('photos')!;

	// The bones of an album: its photos' shapes, width over height, a row at a time.
	const FRAMES = [
		[1.5, 0.75, 1.33],
		[0.8, 1.5, 1.5]
	];

	/**
	 * Whether the member's server keeps no spaces. It can't give the site leave
	 * to use one, so there is nothing to ask it to allow: the pool is read from
	 * the group's host.
	 */
	const readOnly = $derived(spaceless.has(account.did));

	// The pool opens for a member when they come in, once their sign-in allows it, and not
	// while the room is being built and shut to them (UNDER_CONSTRUCTION in src/lib/rooms.ts).
	$effect(() => {
		const session = account.photos === 'no' && !readOnly ? null : account.session;
		const allowed = gate(room).kind === 'open';
		untrack(() => void photos.connect(session, allowed));
	});

	const space = $derived(photos.space);
	const status = $derived(space?.showing ?? 'opening');
	const albums = $derived(space?.albums ?? []);
	const viewer = $derived(account.did);
	const isAdmin = $derived(admin());
	const groupName = $derived(group.face?.displayName ?? 'simcluster');
	const mustAllow = $derived(
		(!readOnly && (account.photos === 'no' || !!space?.mustAllow)) ||
			(status === 'denied' && space?.denied === 'sign-in')
	);

	const by = (did: string): Author => ({ id: did, name: nameOf(did) });

	/** How much of someone's album or comment the member sees: all, a stub, or nothing yet. */
	function sightOf(item: { id: string; repo: string }): Veil | null | 'wait' {
		const seen = hidden.sight(item.repo);
		if (seen === 'wait') return 'wait';
		return seen ? hidden.veilOf({ id: item.id, veil: seen }) : null;
	}

	const readable = $derived(
		albums.flatMap((album) => {
			const veil = sightOf(album);
			return veil === 'wait' ? [] : [{ album, veil }];
		})
	);
	/** The albums in the list: not those the member has chosen, on Bluesky, to leave out for their warnings. */
	const shown = $derived(readable.filter(({ album }) => !warned(album)?.leaveOut));

	// The album that is open is in the address, so it can be linked to.
	const openId = $derived(page.url.searchParams.get('album'));
	const open = $derived(albums.find((album) => album.id === openId) ?? null);
	// Still `wait` while it isn't known whether there is a block: the album isn't shown until it is.
	const openSight = $derived(open ? sightOf(open) : null);
	const openVeil = $derived(openSight === 'wait' ? null : openSight);
	const linkTo = (id: string) => resolve(`/photos?album=${encodeURIComponent(id)}`);

	/* ── Making an album ── */

	let compose = $state<ReturnType<typeof Compose>>();

	function made(id: string) {
		compose?.close();
		void goto(linkTo(id));
	}

	/*
	 * ── Content warnings ──
	 * An album that carries one is covered, left out of the list or shown, as
	 * the member has chosen on Bluesky (src/lib/labels), and until the site
	 * can read that, covered until they choose to see it. Its pictures aren't
	 * fetched until then.
	 */

	let shownWarned = $state<Set<string>>(new Set());
	const warned = (album: Album) => coverFor(album.warnings, labelChoices.viewer, album.repo);

	/** What covers an album now, or null: nothing does, or the member has chosen to see it. */
	function covered(album: Album): Cover | null {
		const cover = warned(album);
		return cover && (cover.shut || !shownWarned.has(album.id)) ? cover : null;
	}

	function reveal(album: Album) {
		shownWarned = new Set([...shownWarned, album.id]);
	}

	/* ── An album ── */

	let looking = $state<number | null>(null);
	/** How wide the album's gallery is, which its rows are laid out to fill (src/lib/photos/rows.ts). */
	let galleryWidth = $state(0);
	const fit = $derived(fitFor(galleryWidth));
	const rows = $derived(
		open
			? rowsFor(
					open.photos.map((photo) => photo.width / photo.height),
					galleryWidth,
					fit
				)
			: []
	);
	let busy = $state<string | null>(null);
	/** Whether the last comment went in, for the button's "Posted". */
	let commented = $state(false);
	let actError = $state<string | null>(null);
	let sure = $state(false);
	/** Whether the form for adding photos to your album is open. */
	let adding = $state(false);
	let said = $state('');
	let focus = $state<string | null>(null);
	let replyTo = $state<Comment | null>(null);
	let field = $state<HTMLTextAreaElement>();

	// Going to another album starts its forms afresh.
	$effect(() => {
		void openId;
		untrack(() => {
			looking = null;
			said = '';
			focus = null;
			replyTo = null;
			sure = false;
			adding = false;
			actError = null;
		});
	});

	const saidLeft = $derived(COMMENT_CHARS - graphemes(said.trim()));
	const sayProblem = $derived(commentProblem(said));
	const photoNumber = (album: Album, uri: string) =>
		album.photos.findIndex((photo) => photo.uri === uri) + 1;
	const commentByUri = $derived(new Map((open?.comments ?? []).map((c) => [c.uri, c])));
	const replyingTo = $derived(replyTo && !sightOf(replyTo) ? replyTo : null);

	/** A comment's place on the page, so what answers it can lead up to it. */
	const anchorOf = (c: Comment) => `ph-c-${c.rkey}-${c.repo.slice(-6)}`;

	function goUp(c: Comment) {
		const to = document.getElementById(anchorOf(c));
		if (!to) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		to.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
		to.focus({ preventScroll: true });
	}

	/** Why the last write didn't save, taken from the pool so it shows beside what was pressed. */
	function whyNot(): string {
		const why = space?.error ?? 'That didn’t save. Try again in a moment.';
		space?.dismiss();
		return why;
	}

	async function act(name: string, run: () => Promise<boolean>) {
		if (busy || !space) return false;
		busy = name;
		actError = null;
		try {
			const done = await run();
			if (!done) actError = whyNot();
			return done;
		} finally {
			busy = null;
		}
	}

	const fave = (album: Album) => act('fave', () => space!.fave(album));

	async function about(photo: string) {
		focus = photo;
		await tick();
		field?.focus();
	}

	async function answer(comment: Comment) {
		replyTo = comment;
		await tick();
		field?.focus();
	}

	function comment(event: SubmitEvent, album: Album) {
		event.preventDefault();
		if (sayProblem) return;
		commented = false;
		void act('comment', async () => {
			const done = await space!.comment(album, said, { focus, replyTo: replyTo?.uri ?? null });
			commented = done;
			if (done) {
				said = '';
				focus = null;
				replyTo = null;
			}
			return done;
		});
	}

	const unsay = (c: Comment) => act('unsay', () => space!.uncomment(c.rkey));

	const forget = (album: Album) =>
		act('delete', async () => {
			const gone = await space!.deleteAlbum(album);
			if (gone) void goto(resolve('/photos'));
			return gone;
		});
</script>

{#snippet heart(filled: boolean)}
	<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
		<path
			d="M10 16.2s-6-3.6-6-8A3.3 3.3 0 0 1 10 6a3.3 3.3 0 0 1 6 2.2c0 4.4-6 8-6 8z"
			fill={filled ? 'currentColor' : 'none'}
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

{#snippet bubble()}
	<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
		<path
			d="M2.5 4.5A1.5 1.5 0 0 1 4 3h8a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 11H7.5l-3 2.5V11H4a1.5 1.5 0 0 1-1.5-1.5z"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

{#snippet replyArrow()}
	<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M6.5 4 3 7.5 6.5 11M3.5 7.5h6a3.5 3.5 0 0 1 3.5 3.5v1"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
		/>
	</svg>
{/snippet}

<!-- An album card while the albums are on their way: the shape of one, in bones. -->
{#snippet albumBone(w: number)}
	<li class="album">
		<span class="entry">
			<span class="pile">
				<span class="print" style:width="{w + 30}%" style:--shape="4 / 3">
					<i class="bone" data-shape="block"></i>
				</span>
			</span>
			<span class="about">
				<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
				<i class="bone" style:--bone-w="9em"></i>
				<i class="bone tally" style:--bone-w="5em"></i>
			</span>
		</span>
	</li>
{/snippet}

<!-- What a content warning covers an album's pictures with, as the Feed covers a post's. -->
{#snippet hatch(cover: Cover)}
	<span class="hatch"><span class="mono">{cover.says}</span></span>
{/snippet}

<!--
  An album in the list: its cover on top of up to two of its next photos,
  as prints in a pile (src/lib/photos/stack.ts). Behind a content warning
  the prints under the cover are blank, and the cover says what it warns of.
-->
{#snippet entry(album: Album)}
	{const hide = $derived(covered(album))}
	<a href={linkTo(album.id)}>
		<span class="pile">
			{#each pileFor( album.id, album.photos.map((photo) => photo.width / photo.height) ) as print (print.depth)}
				{const photo = $derived(print.photo === null ? null : album.photos[print.photo])}
				<span
					class="print"
					data-depth={print.depth}
					style:width="{print.width * 100}%"
					style:--shape={print.shape}
					style:--tilt="{print.tilt}deg"
					style:--x="{print.shift[0] * 100}%"
					style:--y="{print.shift[1] * 100}%"
					style:z-index={3 - print.depth}
				>
					{#if hide && !print.depth}
						{@render hatch(hide)}
					{:else if photo && !hide && space}
						<Picture {space} {photo} />
					{:else if !photo}
						<span class="none small muted">No photos</span>
					{/if}
				</span>
			{/each}
		</span>
		<span class="about">
			<span class="t">{album.title || 'Untitled album'}</span>
			<Byline by={by(album.repo)} at={album.at} peek={false} />
			<span class="tally mono">
				<span>{count(album.photos.length, 'photo')}</span>
				{#if album.faves.length}
					<span class="n">
						{@render heart(false)}{album.faves.length}<span class="sr-only">
							{album.faves.length === 1 ? 'favourite' : 'favourites'}
						</span>
					</span>
				{/if}
				{#if album.comments.length}
					<span class="n">
						{@render bubble()}{album.comments.length}<span class="sr-only">
							{album.comments.length === 1 ? 'comment' : 'comments'}
						</span>
					</span>
				{/if}
			</span>
		</span>
	</a>
{/snippet}

<RoomShell
	{room}
	title={open && !openSight ? open.title || 'Untitled album' : room.name}
	opening={status === 'opening' && !mustAllow
		? { text: 'Opening the photos…', progress: space?.progress }
		: null}
>
	{#snippet bones()}
		{#if openId}
			<div class="photos" data-view="album">
				<div class="album-view">
					<div class="hero">
						<p class="kicker"><i class="bone" style:--bone-w="8em"></i></p>
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h2 class="display"><i class="bone" style:--bone-w="70%"></i></h2>
						<div class="credit">
							<div class="by">
								<i class="bone" data-shape="disc" style:--bone-s="28px"></i>
								<i class="bone" style:--bone-w="11em"></i>
							</div>
						</div>
					</div>
					<div class="gallery" style:--gap="8px">
						{#each FRAMES as row, r (r)}
							<div class="row">
								{#each row as shape, i (i)}
									<i class="bone frame" data-shape="block" style:--shape={shape}></i>
								{/each}
							</div>
						{/each}
					</div>
				</div>
			</div>
		{:else}
			<div class="photos">
				<div class="lists">
					<p class="small lede"><i class="bone" style:--bone-w="80%"></i></p>
					<ul class="grid">
						{#each [58, 72, 44, 66] as w (w)}
							{@render albumBone(w)}
						{/each}
					</ul>
				</div>
				{@render composeBones(3)}
			</div>
		{/if}
	{/snippet}

	{#if space?.error && (status === 'live' || status === 'error')}
		<p class="notice" role="alert">
			<span>{space.error}</span>
			<button class="btn" data-size="small" data-kind="quiet" onclick={() => space?.dismiss()}>
				OK
			</button>
		</p>
	{/if}

	{#if mustAllow}
		<div class="card say">
			<h2 class="display">Let the site open the photos</h2>
			<p>
				{groupName}’s photos are kept where only its members can read them. To show them here, and
				to share yours, the site needs one more permission from your sign-in: to read and add to the
				group’s photos, and to upload pictures.
			</p>
			<div class="row">
				<button
					class="btn"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.allowPhotos()}
				>
					{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your server'}`}
				</button>
			</div>
			<p class="small muted">
				It covers the group’s photos and uploading pictures, and nothing else of yours.
			</p>
		</div>
	{:else if status === 'missing'}
		<div class="card say">
			<h2 class="display">No photos to open yet</h2>
			<p>
				{groupName} hasn’t made its members-only photo pool on Grain yet, or doesn’t let you read it.
				Once it has one, albums shared here are seen only by the group’s members, here and on Grain.
			</p>
			{#if isAdmin}
				<p class="small">
					As an admin, you can make it from the group’s page on Grain: connect Grain to the group,
					and choose to keep its galleries for members. That makes the pool (a space of the type
					<code>{GRAIN.type}</code> with the key <code>self</code>, which members read and write)
					and lets Grain show the albums.
					<a href="{REPO_URL}/blob/main/docs/atproto.md">More on the spaces</a>.
				</p>
			{/if}
			<div class="row">
				<a class="btn" href={GRAIN.page} rel="noopener">The group on Grain</a>
			</div>
		</div>
	{:else if status === 'denied'}
		<div class="card say">
			<h2 class="display">The pool won’t let the site in</h2>
			<p>
				{groupName}’s photo pool doesn’t let this site read it. An admin can let it in from the
				group’s settings for its spaces. Grain still shows the albums to members.
			</p>
			<div class="row">
				<a class="btn" href={GRAIN.page} rel="noopener">The group on Grain</a>
			</div>
		</div>
	{:else if openId}
		<div class="photos" data-view="album">
			<div class="album-view">
				{#if open && openSight === 'wait'}
					<div class="card post" aria-busy="true" aria-label="Opening the album">
						<span class="t"><i class="bone" style:--bone-w="45%"></i></span>
						<i class="bone" style:--bone-w="12em"></i>
					</div>
				{:else if open && openVeil}
					<div class="card post">
						<Veiled veil={openVeil} what="album" ids={[open.id]} />
						<p><a href={resolve('/photos')}>Every album</a></p>
					</div>
				{:else if open}
					<header class="hero">
						<p class="kicker mono">
							<span>Album</span>
							<span>{count(open.photos.length, 'photo')}</span>
							{#if open.warnings.length}
								<span class="pill" title="Content warning">{warningNames(open.warnings)}</span>
							{/if}
						</p>
						<h2 class="display">{open.title || 'Untitled album'}</h2>
						{#if open.description}<p class="lede">{open.description}</p>{/if}
						<div class="credit">
							<div class="by">
								<Disc author={by(open.repo)} size={28} peek /><Byline
									by={by(open.repo)}
									at={open.at}
								/>
							</div>
							<button
								class="act"
								type="button"
								aria-pressed={!!open.myFave}
								data-on={open.myFave ? '' : undefined}
								disabled={!!busy}
								title={open.myFave ? 'Take back your favourite' : 'Favourite this album'}
								onclick={() => fave(open)}
							>
								{@render heart(!!open.myFave)}
								Favourite
								<span class="mono">{open.faves.length || ''}</span>
							</button>
						</div>
					</header>

					{const cover = $derived(covered(open))}
					{#if open.photos.length && cover}
						<div class="gate">
							<MediaCover
								{cover}
								note="Whoever shared this album put a content warning on it."
								offer
								lift={() => reveal(open)}
							/>
						</div>
					{:else if open.photos.length}
						<div
							class="gallery"
							role="list"
							aria-label="Photos"
							style:--gap="{fit.gap}px"
							bind:clientWidth={galleryWidth}
						>
							{#each rows as row, r (r)}
								<div class="row" role="none" style:height="{row.height}px">
									{#each row.photos as i (open.photos[i].uri)}
										{const photo = $derived(open.photos[i])}
										{const shape = $derived(shapeOf(photo.width / photo.height))}
										<div
											class="cell"
											role="listitem"
											style:flex={row.fills ? `${shape} 1 0px` : 'none'}
											style:width={row.fills ? null : `${shape * row.height}px`}
										>
											<button class="shot" type="button" onclick={() => (looking = i)}>
												{#if space}<Picture {space} {photo} />{/if}
												<span class="sr-only">
													Photo {i + 1}{photo.alt ? `: ${photo.alt}` : ''}
												</span>
											</button>
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{:else}
						<p class="card empty">
							There are no photos left in this album.{open.mine
								? ' You can add some, or delete it.'
								: ''}
						</p>
					{/if}

					<div class="talk-col">
						{#key open.id}
							<h3 class="talk" id="comments">
								<Roll value={open.comments.length} />
								{open.comments.length === 1 ? 'comment' : 'comments'}
							</h3>
							{#each open.comments as c (c.uri)}
								{const veil = $derived(sightOf(c))}
								{#if veil !== 'wait'}
									<article
										class="card post talk"
										id={anchorOf(c)}
										tabindex="-1"
										data-veiled={veil || undefined}
										in:fresh
									>
										{#if veil}
											<Veiled {veil} what="comment" ids={[c.id]} />
										{:else}
											<div class="by">
												<Disc author={by(c.repo)} size={26} peek /><Byline
													by={by(c.repo)}
													at={c.at}
												/>
												{#if c.repo === viewer}
													<button
														class="btn by-more"
														data-size="small"
														data-kind="quiet"
														type="button"
														disabled={!!busy}
														onclick={() => unsay(c)}
													>
														Delete
													</button>
												{/if}
											</div>
											{#if c.replyTo}
												{const to = $derived(commentByUri.get(c.replyTo))}
												{#if to && !sightOf(to)}
													<button class="answers" type="button" onclick={() => goUp(to)}>
														<span class="sr-only">In reply to</span>
														<span class="answers-disc" aria-hidden="true">
															<Disc author={by(to.repo)} size={16} />
														</span>
														<span class="answers-who">{nameOf(to.repo)}</span>
														<span class="answers-says">{snippet(to.text, 140)}</span>
													</button>
												{:else}
													<span class="answers" data-gone>
														<span class="sr-only">In reply to:</span>
														<span class="answers-says">
															{to ? 'A hidden comment' : 'A comment that isn’t here'}
														</span>
													</span>
												{/if}
											{/if}
											<p class="text">{c.text}</p>
											<div class="acts">
												<button class="act" type="button" onclick={() => answer(c)}>
													{@render replyArrow()}
													Reply<span class="sr-only"> to {nameOf(c.repo)}</span>
												</button>
												{#if c.focus && photoNumber(open, c.focus)}
													{const n = $derived(photoNumber(open, c.focus))}
													<button
														class="act"
														type="button"
														disabled={!!covered(open)}
														onclick={() => (looking = n - 1)}
													>
														{#if space && !covered(open)}
															<span class="thumb" aria-hidden="true">
																<Picture {space} photo={open.photos[n - 1]} />
															</span>
														{/if}
														About photo {n}
													</button>
												{/if}
											</div>
										{/if}
									</article>
								{/if}
							{/each}
						{/key}

						<div class="card form talk">
							<form onsubmit={(e) => comment(e, open)}>
								<label class="label" for="ph-comment">
									{account.name ? `Comment as ${account.name}` : 'Comment'}
								</label>
								{#if replyingTo}
									<div class="replying" in:fold out:fold>
										{@render replyArrow()}
										<span class="replying-what">
											Replying to <strong>{nameOf(replyingTo.repo)}</strong>
											<span class="replying-says">{snippet(replyingTo.text, 140)}</span>
										</span>
										<button
											class="replying-off"
											type="button"
											title="Don’t reply"
											onclick={() => {
												replyTo = null;
												field?.focus();
											}}
										>
											<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
												<path
													d="m4 4 8 8m0-8-8 8"
													fill="none"
													stroke="currentColor"
													stroke-width="1.6"
												/>
											</svg>
											<span class="sr-only">Don’t reply: comment on the album</span>
										</button>
									</div>
								{/if}
								{#if focus && photoNumber(open, focus)}
									{const n = $derived(photoNumber(open, focus))}
									<div class="replying" in:fold out:fold>
										{#if space && !covered(open)}
											<span class="thumb" aria-hidden="true">
												<Picture {space} photo={open.photos[n - 1]} />
											</span>
										{/if}
										<span class="replying-what">About photo {n}</span>
										<button
											class="replying-off"
											type="button"
											title="About the whole album"
											onclick={() => {
												focus = null;
												field?.focus();
											}}
										>
											<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
												<path
													d="m4 4 8 8m0-8-8 8"
													fill="none"
													stroke="currentColor"
													stroke-width="1.6"
												/>
											</svg>
											<span class="sr-only">Comment on the whole album instead</span>
										</button>
									</div>
								{/if}
								<textarea
									id="ph-comment"
									class="field"
									rows="3"
									bind:value={said}
									bind:this={field}
									required></textarea>
								<div class="submit">
									<BusyButton
										label="Post comment"
										doing="Posting"
										done="Posted"
										busy={busy === 'comment'}
										ok={commented}
										data-kind="primary"
										type="submit"
										disabled={!!sayProblem || (!!busy && busy !== 'comment')}
									/>
									{#if saidLeft < 40}
										<span class="mono count" data-over={saidLeft < 0 || undefined}>{saidLeft}</span>
									{/if}
								</div>
							</form>
						</div>
					</div>

					{#if space}
						<Viewer {space} album={open} bind:index={looking} oncomment={about} />
					{/if}
				{:else}
					<div class="card post">
						<h2>That album is not here</h2>
						<p class="muted">
							Whoever shared it may have deleted it, or the group took it down. Or the photos are
							still being read: give it a moment.
						</p>
						<p><a href={resolve('/photos')}>Every album</a></p>
					</div>
				{/if}
			</div>

			{#if open && !openSight}
				<aside class="side" {@attach fades}>
					{#if actError}
						<p class="notice" role="alert"><span>{actError}</span></p>
					{/if}

					{#if open.mine}
						<section class="card part" aria-labelledby="ph-yours">
							<h3 id="ph-yours">Your album</h3>
							{#if adding && space}
								<AlbumForm
									{space}
									to={open}
									onmade={() => (adding = false)}
									oncancel={() => (adding = false)}
								/>
							{:else}
								<div class="row">
									{#if sure}
										<button
											class="btn gone"
											type="button"
											disabled={!!busy}
											onclick={() => forget(open)}
										>
											{busy === 'delete' ? 'Deleting…' : 'Delete it for good'}
										</button>
										<button
											class="btn"
											data-kind="quiet"
											type="button"
											onclick={() => (sure = false)}
										>
											Keep it
										</button>
									{:else}
										{#if open.photos.length < MAX_PHOTOS}
											<button
												class="btn"
												type="button"
												disabled={!!busy}
												onclick={() => (adding = true)}
											>
												Add photos
											</button>
										{/if}
										<button
											class="btn"
											data-kind="quiet"
											type="button"
											onclick={() => (sure = true)}
										>
											Delete
										</button>
									{/if}
								</div>
								{#if sure}
									<p class="small muted">
										The photos, and your own comments and favourite on it, go with it, here and on
										Grain.
									</p>
								{:else if open.photos.length >= MAX_PHOTOS}
									<p class="small muted">
										It holds {MAX_PHOTOS} photos, as many as an album can.
									</p>
								{/if}
							{/if}
						</section>
					{/if}

					{#if open.faves.length}
						<section class="part" aria-labelledby="ph-faves">
							<h3 id="ph-faves">Favourited by</h3>
							<ul class="voices">
								{#each open.faves as f (f.uri)}
									{#if !hidden.sight(f.repo)}
										<li>
											<PeekButton class="voice" did={f.repo} name={nameOf(f.repo)}>
												<Disc author={by(f.repo)} size={24} />
												<span class="who name">{nameOf(f.repo)}</span>
											</PeekButton>
										</li>
									{/if}
								{/each}
							</ul>
						</section>
					{/if}

					<p class="small">
						<a href={resolve('/photos')}>Every album ({shown.length})</a>
					</p>
				</aside>
			{/if}
		</div>
	{:else}
		<div class="photos">
			<div class="lists">
				<p class="small muted lede">
					Only {groupName}’s members can see the photos here. Each album is a gallery on
					<a href={GRAIN.page} rel="noopener">Grain</a> too, and galleries shared there with the group
					show here.
				</p>

				{#if shown.length}
					<ul class="grid">
						{#each shown as { album, veil }, i (album.id)}
							<li class="album" animate:moved={{ i }} in:fresh={{ parted: true }}>
								{#if veil}
									<span class="card entry stub">
										<Veiled {veil} what="album" ids={[album.id]} />
									</span>
								{:else}
									{@render entry(album)}
								{/if}
							</li>
						{/each}
					</ul>
				{:else if !readable.length}
					<p class="card empty">No albums yet. Share the first.</p>
				{/if}
				<LeftOut n={readable.length - shown.length} what="album" />
			</div>

			<Compose
				bind:this={compose}
				title="Share an album"
				action="New album"
				note="Only {groupName}’s members will see it, here and on Grain."
			>
				{#if space}
					{#key space.did}
						<AlbumForm {space} onmade={made} />
					{/key}
				{/if}
			</Compose>
		</div>
	{/if}
</RoomShell>

<style>
	.photos {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.lists {
		display: grid;
		gap: 12px;
	}

	.lede {
		margin: 0;
	}

	/* The albums, as piles of prints on the room's paper. */
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 15em), 1fr));
		gap: 28px 24px;
	}

	.album a,
	.album .entry {
		display: grid;
		gap: 4px;
		align-content: start;
		height: 100%;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-card);
	}

	.album a:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 4px;
	}

	/*
	 * A pile: a box of the same shape for every album (PILE in
	 * src/lib/photos/stack.ts), so the titles under a row of them line up,
	 * with its prints in the middle, one on another. A print is its photo
	 * whole, at its own shape, on a border of paper; content-box, so the
	 * border doesn't crop the photo.
	 */
	.pile {
		display: grid;
		place-items: center;
		aspect-ratio: 5 / 4;
		padding: 14px;
	}

	.print {
		grid-area: 1 / 1;
		position: relative;
		display: block;
		box-sizing: content-box;
		aspect-ratio: var(--shape);
		overflow: hidden;
		background: var(--bg-secondary);
		border: 5px solid var(--bg-elevated);
		border-radius: 2px;
		box-shadow:
			0 0 0 var(--edge) var(--border-subtle),
			var(--shadow-tool);
		rotate: var(--tilt, 0deg);
		translate: var(--x, 0) var(--y, 0);
		transition:
			rotate var(--motion-panel) var(--ease-soft),
			translate var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-quick) var(--ease-soft);
	}

	.print :global(.picture),
	.print .bone,
	.print .hatch,
	.print .none {
		position: absolute;
		inset: 0;
	}

	.print .bone {
		width: 100%;
		height: 100%;
		border-radius: 0;
	}

	/* Picked up: the cover lifts. The prints under it fan out, unless less motion is asked for. */
	.album a:is(:hover, :focus-visible) .print[data-depth='0'] {
		box-shadow:
			0 0 0 var(--edge) var(--border-subtle),
			var(--shadow-pop);
	}

	.album a:is(:hover, :focus-visible) .t {
		text-decoration: underline;
		text-decoration-color: var(--room);
		text-decoration-thickness: 2px;
		text-underline-offset: 3px;
	}

	@media (prefers-reduced-motion: no-preference) {
		.album a:is(:hover, :focus-visible) .print[data-depth='0'] {
			translate: 0 -4px;
		}

		.album a:is(:hover, :focus-visible) .print:not([data-depth='0']) {
			rotate: calc(var(--tilt) * 1.6);
			translate: calc(var(--x) * 1.7) calc(var(--y) * 1.7);
		}
	}

	.none {
		display: grid;
		place-items: center;
		background: var(--bg-elevated);
	}

	/*
	 * Pictures behind a content warning, as the Feed covers a labelled
	 * post's (src/lib/feed/PostEmbed.svelte): the paper, ruled across, and
	 * what the warning says.
	 */
	.hatch {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 8px;
		padding: 16px;
		text-align: center;
		background: var(--surface-subtle);
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 10px,
			var(--border-subtle) 10px 11px
		);
	}

	.hatch .mono {
		font-weight: 600;
		color: var(--text-secondary);
	}

	.about {
		display: grid;
		gap: 4px;
		align-content: start;
		padding: 0 4px;
	}

	.stub {
		padding: 14px 16px;
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	/* How many photos, favourites and comments: figures, as the Feed counts likes. */
	.tally {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 12px;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.tally .n {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.about .tally {
		margin-top: 2px;
	}

	.empty {
		padding: 14px 18px;
	}

	.say {
		display: grid;
		gap: 12px;
		max-width: 560px;
		padding: 20px;
	}

	.gone {
		color: var(--danger);
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		margin-bottom: 12px;
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-primary);
		background: var(--danger-soft);
		border: 1px solid var(--danger-border);
		border-radius: var(--radius-control);
	}

	/*
	 * An album: its header, then its photos across the whole room, as large
	 * as the width allows, then the talk about it beside what can be done
	 * about it (the side, which stays in view down a long talk).
	 */
	.photos[data-view='album'] {
		grid-template-areas:
			'head head'
			'gallery gallery'
			'talk side';
		gap: 16px var(--cell);
	}

	.album-view {
		display: contents;
	}

	.album-view > .post,
	.album-view > .hero {
		grid-area: head;
	}

	/*
	 * An album's own heading, on the room's paper rather than a card, as the
	 * group's page opens (src/routes/group/+page.svelte): what it is and how
	 * many photos, small and spaced; its title, large; what its creator says
	 * about it; then who shared it and the favourite, on one line.
	 */
	.hero {
		display: grid;
		gap: 10px;
		padding: 12px 0 16px;
	}

	.hero .kicker {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		margin: 0;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}

	.hero .kicker > span + span:not(.pill)::before {
		content: '·';
		margin-right: 10px;
	}

	.hero .kicker .pill {
		text-transform: none;
		letter-spacing: normal;
	}

	.hero h2 {
		max-width: 24ch;
		font-size: clamp(2.1rem, 5.2cqw, 3.6rem);
		line-height: 1.02;
		overflow-wrap: anywhere;
		text-wrap: balance;
	}

	.hero .lede {
		max-width: 62ch;
		margin: 2px 0 0;
		font-size: 1.12rem;
		line-height: 1.5;
		color: var(--text-secondary);
		white-space: pre-line;
	}

	.credit {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 18px;
		margin-top: 6px;
	}

	.album-view > .gallery,
	.album-view > .gate,
	.album-view > .empty {
		grid-area: gallery;
	}

	.talk-col {
		grid-area: talk;
		display: grid;
		gap: 12px;
		align-content: start;
		min-width: 0;
		max-width: calc(var(--cell) * 22);
	}

	.side {
		grid-area: side;
	}

	.post {
		display: grid;
		/* minmax(0, …): a long reply line ends in an ellipsis instead of widening the card. */
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		padding: 18px 20px;
	}

	.post h2 {
		font-size: 1.5rem;
		overflow-wrap: anywhere;
	}

	.by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}

	.text {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	/*
	 * Under the album and each comment: what can be done with it, in the
	 * forum's quiet buttons (src/lib/forum/ReplyTree.svelte). The favourite
	 * is drawn as the Feed draws a like (src/lib/feed/PostActions.svelte):
	 * what someone has done is in the room's ink, on a wash of it.
	 */
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
	}

	.post .acts:last-child {
		margin-bottom: -4px;
	}

	.act {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		padding: 0 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	/* The comments' row lines up with the words above it. */
	.talk .acts {
		margin-left: -8px;
	}

	@media (hover: hover) {
		.act:hover:not(:disabled) {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.act:disabled {
		cursor: not-allowed;
		opacity: 0.45;
	}

	.act[aria-pressed] {
		padding: 0 10px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
	}

	@media (hover: hover) {
		.act[aria-pressed]:hover:not(:disabled) {
			border-color: var(--border-strong);
		}
	}

	.act[aria-pressed]:active:not(:disabled) {
		background: var(--bg-secondary);
		transform: translateY(1px);
	}

	.act .mono {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.act .mono:empty {
		display: none;
	}

	.act[data-on] {
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) 9%, var(--bg-elevated));
		border-color: color-mix(in srgb, var(--room) 45%, var(--border-medium));
	}

	@media (hover: hover) {
		.act[data-on]:hover:not(:disabled) {
			color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
			background: color-mix(in srgb, var(--room) 15%, var(--bg-elevated));
			border-color: var(--room);
		}
	}

	/* A photo named beside what is said of it: the picture, small. */
	.thumb {
		display: block;
		flex: none;
		width: 20px;
		height: 20px;
		overflow: hidden;
		border-radius: 2px;
	}

	.thumb :global(.picture) {
		width: 100%;
		height: 100%;
	}

	/*
	 * The photos, each whole and at its own shape, in rows that fill the
	 * width (src/lib/photos/rows.ts works out each row's height): the photos
	 * in a full row share its width by their shapes; a last row that isn't
	 * full sits at their own widths.
	 */
	.gallery {
		display: grid;
		gap: var(--gap);
		min-width: 0;
	}

	.row {
		display: flex;
		gap: var(--gap);
	}

	.cell {
		min-width: 0;
		height: 100%;
	}

	.shot {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		overflow: hidden;
		background: var(--bg-secondary);
		border: 0;
		border-radius: var(--radius-control);
		cursor: zoom-in;
	}

	/* A photo's stand-in: as wide as its shape asks beside the others, so a row fills the width. */
	.frame {
		--bone-w: auto;
		--bone-h: auto;

		flex: var(--shape) 1 0px;
		aspect-ratio: var(--shape);
	}

	/* A phone fits about one to a row. */
	@media (max-width: 760px) {
		.frame {
			flex-grow: 1;
		}

		.frame:not(:first-child) {
			display: none;
		}
	}

	.shot:disabled {
		cursor: default;
	}

	.shot :global(.picture) {
		width: 100%;
		height: 100%;
	}

	.shot:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	h3 {
		margin-top: 8px;
	}

	/* Delete, for your own comment, at the far end of its name, where the rooms put their "…". */
	.by .by-more {
		margin-left: auto;
	}

	.post[data-veiled] {
		padding-block: 12px;
	}

	.post:focus-visible {
		outline-offset: 3px;
	}

	/* Over a reply: whose comment it answers and how that starts, as a way up to it (as in the chat). */
	.answers {
		display: flex;
		justify-self: start;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		min-height: 24px;
		margin: -4px 0 -2px -6px;
		padding: 1px 6px;
		font: inherit;
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	button.answers {
		cursor: pointer;
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		button.answers:hover {
			color: var(--text-primary);
			background: color-mix(in srgb, var(--room) 10%, transparent);
		}

		button.answers:hover .answers-says {
			color: inherit;
		}
	}

	.answers-disc {
		display: inline-flex;
		flex: none;
	}

	.answers-who {
		flex: none;
		font-weight: 600;
	}

	.answers-says {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-tertiary);
	}

	.answers[data-gone] .answers-says {
		color: var(--text-tertiary);
	}

	.form {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	form {
		display: grid;
		gap: 10px;
		justify-items: start;
	}

	form textarea {
		width: 100%;
	}

	form .label {
		margin-bottom: 0;
	}

	/* Above the box: what the comment will answer, or which photo it is about, as the chat says what a line replies to. */
	.replying {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-width: 0;
		padding-left: 4px;
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	.replying > svg {
		flex: none;
		color: var(--room);
	}

	.replying-what {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.replying-says {
		margin-left: 4px;
		color: var(--text-tertiary);
	}

	.replying-off {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		min-height: 28px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.replying-off:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.submit {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	/* How much is left, once little is: as the status box counts it. */
	.count {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.count[data-over] {
		font-weight: 600;
		color: var(--danger);
	}

	.part {
		display: grid;
		gap: 10px;
		padding: 16px 18px;
	}

	.part h3 {
		margin: 0;
	}

	/* Beside an open album: what you can do about it. It stays in view down a long album. */
	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 12px;
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	.voices {
		display: grid;
		gap: 8px;
	}

	.voices li,
	.voices li :global(.voice) {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.voices li :global(.voice) {
		flex: 1;
	}

	.who {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* One column: what you can do about an album comes after its photos and before the talk about it. */
	@container (max-width: 920px) {
		.photos[data-view='album'] {
			grid-template-columns: minmax(0, 1fr);
			grid-template-areas: 'head' 'gallery' 'side' 'talk';
			gap: 12px;
		}

		.side {
			max-width: calc(var(--cell) * 22);
			position: static;
			max-height: none;
			margin: 0 0 12px;
			padding: 0;
			overflow: visible;
		}
	}

	@media (max-width: 760px) {
		.photos {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
			/* Room for the button that shares an album, so it never sits on the last one. */
			padding-bottom: 56px;
		}

		.photos[data-view='album'] {
			gap: 12px;
			padding-bottom: 0;
		}

		/* Two albums across, so a phone shows more than one at a time. */
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 9em), 1fr));
			gap: 20px 12px;
		}

		.pile {
			padding: 10px;
		}

		.print {
			border-width: 3px;
		}

		.about {
			padding: 0 2px;
		}

		.post {
			padding: 16px;
		}

		.post h2 {
			font-size: 1.3rem;
		}
	}
</style>
