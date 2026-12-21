<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { GRAIN } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { count } from '#lib/data/text.ts';
	import type { Author, Veil } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { graphemes, warningName, type Album, type Comment } from '#lib/photos/album.ts';
	import { COMMENT_CHARS, commentProblem } from '#lib/photos/draft.ts';
	import NewAlbum from '#lib/photos/NewAlbum.svelte';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import Picture from '#lib/photos/Picture.svelte';
	import Viewer from '#lib/photos/Viewer.svelte';
	import { REPO_URL } from '#lib/site.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fresh, moved } from '#lib/ui/motion.ts';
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
	 * `?album=<repo/rkey>` in the address opens one album, so it can be
	 * linked to.
	 */

	const room = roomById('photos')!;

	// The pool opens for a member when they come in, once their sign-in allows it.
	$effect(() => {
		const session = account.photos === 'no' ? null : account.session;
		const member = access().kind === 'member';
		untrack(() => void photos.connect(session, member));
	});

	const space = $derived(photos.space);
	const status = $derived(space?.status ?? 'opening');
	const albums = $derived(space?.albums ?? []);
	const viewer = $derived(account.did);
	const isAdmin = $derived(!!group.standing?.roles.includes('admin'));
	const groupName = $derived(group.face?.displayName ?? 'simcluster');
	const mustAllow = $derived(
		account.photos === 'no' ||
			!!space?.mustAllow ||
			(status === 'denied' && space?.denied === 'sign-in')
	);

	const by = (did: string): Author => ({ id: did, name: nameOf(did) });

	/** How much of someone's album or comment the member sees: all, a stub, or nothing yet. */
	function sightOf(item: { id: string; repo: string }): Veil | null | 'wait' {
		const seen = hidden.sight(item.repo);
		if (seen === 'wait') return 'wait';
		return seen ? hidden.veilOf({ id: item.id, veil: seen }) : null;
	}

	const shown = $derived(
		albums.flatMap((album) => {
			const veil = sightOf(album);
			return veil === 'wait' ? [] : [{ album, veil }];
		})
	);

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

	/* ── Content warnings: an album that carries one is blurred until the member chooses to see it ── */

	let seenWarned = $state<Set<string>>(new Set());
	const blurred = (album: Album) => album.warnings.length > 0 && !seenWarned.has(album.id);
	const warningWords = (album: Album) => album.warnings.map(warningName).join(', ');

	/** "6 photos · 2 favourites · 3 comments", leaving out what there is none of (but the photos). */
	const countsOf = (album: Album) =>
		[
			count(album.photos.length, 'photo'),
			album.faves.length ? count(album.faves.length, 'favourite') : '',
			album.comments.length ? count(album.comments.length, 'comment') : ''
		]
			.filter(Boolean)
			.join(' · ');
	function reveal(album: Album) {
		seenWarned = new Set([...seenWarned, album.id]);
	}

	/* ── An album ── */

	let looking = $state<number | null>(null);
	let busy = $state<string | null>(null);
	let actError = $state<string | null>(null);
	let sure = $state(false);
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
			actError = null;
		});
	});

	const saidLeft = $derived(COMMENT_CHARS - graphemes(said.trim()));
	const sayProblem = $derived(commentProblem(said));
	const photoNumber = (album: Album, uri: string) =>
		album.photos.findIndex((photo) => photo.uri === uri) + 1;
	const commentByUri = $derived(new Map((open?.comments ?? []).map((c) => [c.uri, c])));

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
		void act('comment', async () => {
			const done = await space!.comment(album, said, { focus, replyTo: replyTo?.uri ?? null });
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

{#snippet cover(album: Album)}
	<span class="cover">
		{#if album.photos[0] && space}
			<Picture {space} photo={album.photos[0]} blur={blurred(album)} />
		{:else}
			<span class="none small muted">No photos</span>
		{/if}
		{#if blurred(album)}
			<span class="warned small">{warningWords(album)}</span>
		{/if}
	</span>
{/snippet}

{#snippet entry(album: Album)}
	<a href={linkTo(album.id)}>
		{@render cover(album)}
		<span class="about">
			<span class="t">{album.title || 'Untitled album'}</span>
			<Byline by={by(album.repo)} at={album.at} peek={false} />
			<span class="small muted counts">{countsOf(album)}</span>
		</span>
	</a>
{/snippet}

<RoomShell {room} title={open && !openSight ? open.title || 'Untitled album' : room.name}>
	{#snippet bones()}
		<div class="photos">
			<ul class="grid">
				{#each [58, 72, 44, 66] as w (w)}
					<li class="card album">
						<span class="entry">
							<span class="cover"></span>
							<span class="about">
								<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
								<i class="bone" style:--bone-w="8em"></i>
							</span>
						</span>
					</li>
				{/each}
			</ul>
			{@render composeBones(3)}
		</div>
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
	{:else if status === 'opening'}
		<div class="photos">
			<ul class="grid" aria-busy="true" aria-label="Opening the photos">
				{#each [58, 72, 44] as w (w)}
					<li class="card album">
						<span class="entry">
							<span class="cover"></span>
							<span class="about">
								<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
							</span>
						</span>
					</li>
				{/each}
			</ul>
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
					<div class="card post" aria-busy="true">
						<p class="muted">Opening the album…</p>
					</div>
				{:else if open && openVeil}
					<div class="card post">
						<Veiled veil={openVeil} what="album" ids={[open.id]} />
						<p><a href={resolve('/photos')}>Every album</a></p>
					</div>
				{:else if open}
					<article class="card post" data-first>
						<h2 class="display">{open.title || 'Untitled album'}</h2>
						<div class="by">
							<Disc author={by(open.repo)} size={26} peek /><Byline
								by={by(open.repo)}
								at={open.at}
							/>
						</div>
						{#if open.description}<p class="text">{open.description}</p>{/if}
						{#if open.warnings.length}
							<p class="small">
								<span class="pill">Content warning</span>
								{warningWords(open)}
							</p>
						{/if}
						<div class="row">
							<button
								class="btn"
								data-size="small"
								data-kind={open.myFave ? 'primary' : undefined}
								type="button"
								aria-pressed={!!open.myFave}
								disabled={!!busy}
								onclick={() => fave(open)}
							>
								<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
									<path
										d="M8 13.6s-5.4-3.2-5.4-7A3 3 0 0 1 8 4.8a3 3 0 0 1 5.4 1.8c0 3.8-5.4 7-5.4 7Z"
										fill={open.myFave ? 'currentColor' : 'none'}
										stroke="currentColor"
										stroke-width="1.4"
									/>
								</svg>
								{open.myFave ? 'In your favourites' : 'Add to favourites'}
								{#if open.faves.length}<span class="mono">{open.faves.length}</span>{/if}
							</button>
						</div>
					</article>

					{#if blurred(open)}
						<div class="card warn-gate">
							<p>
								Whoever shared this album put a content warning on it:
								<strong>{warningWords(open)}</strong>.
							</p>
							<button class="btn" type="button" onclick={() => reveal(open)}>
								Show the photos
							</button>
						</div>
					{/if}

					{#if open.photos.length}
						<ul class="shots" aria-label="Photos">
							{#each open.photos as photo, i (photo.uri)}
								<li>
									<button
										class="shot"
										type="button"
										disabled={blurred(open)}
										onclick={() => (looking = i)}
									>
										{#if space}<Picture {space} {photo} blur={blurred(open)} />{/if}
										<span class="sr-only">
											Photo {i + 1}{photo.alt && !blurred(open) ? `: ${photo.alt}` : ''}
										</span>
									</button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="card empty">
							There are no photos left in this album.{open.mine ? ' You can delete it.' : ''}
						</p>
					{/if}

					{#key open.id}
						<h3 class="talk">{count(open.comments.length, 'comment')}</h3>
						{#each open.comments as c (c.uri)}
							{const veil = $derived(sightOf(c))}
							{#if veil !== 'wait'}
								<article class="card post talk comment" in:fresh>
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
													class="btn"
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
										{#if c.replyTo || c.focus}
											<p class="small muted context">
												{#if c.replyTo}
													{const to = $derived(commentByUri.get(c.replyTo))}
													Answering {to && !sightOf(to) ? nameOf(to.repo) : 'a comment'}
												{/if}
												{#if c.focus && photoNumber(open, c.focus)}
													{#if c.replyTo}·{/if}
													<button
														class="link-btn"
														type="button"
														disabled={blurred(open)}
														onclick={() => (looking = photoNumber(open, c.focus!) - 1)}
													>
														About photo {photoNumber(open, c.focus)}
													</button>
												{/if}
											</p>
										{/if}
										<p class="text">{c.text}</p>
										<div class="row">
											<button class="link-btn small" type="button" onclick={() => answer(c)}>
												Answer
											</button>
										</div>
									{/if}
								</article>
							{/if}
						{/each}
					{/key}

					<div class="card form talk">
						<form onsubmit={(e) => comment(e, open)}>
							<label class="label" for="ph-comment">Say something about it</label>
							{#if focus || replyTo}
								<p class="small chips">
									{#if replyTo}
										<span class="chip">
											Answering {nameOf(replyTo.repo)}
											<button type="button" onclick={() => (replyTo = null)}>
												<span aria-hidden="true">×</span><span class="sr-only">Not answering</span>
											</button>
										</span>
									{/if}
									{#if focus && photoNumber(open, focus)}
										<span class="chip">
											About photo {photoNumber(open, focus)}
											<button type="button" onclick={() => (focus = null)}>
												<span aria-hidden="true">×</span><span class="sr-only">
													About the whole album
												</span>
											</button>
										</span>
									{/if}
								</p>
							{/if}
							<textarea
								id="ph-comment"
								class="field"
								rows="3"
								bind:value={said}
								bind:this={field}
								required></textarea>
							<div class="row">
								<button
									class="btn"
									data-kind="primary"
									type="submit"
									disabled={!!sayProblem || !!busy}
								>
									{busy === 'comment' ? 'Posting…' : 'Post comment'}
								</button>
								{#if saidLeft < 40}
									<span class="mono small" data-over={saidLeft < 0 || undefined}>{saidLeft}</span>
								{/if}
							</div>
						</form>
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
									<button class="btn" data-kind="quiet" type="button" onclick={() => (sure = true)}>
										Delete
									</button>
								{/if}
							</div>
							{#if sure}
								<p class="small muted">
									The photos, and your own comments and favourite on it, go with it, here and on
									Grain.
								</p>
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
							<li class="card album" animate:moved={{ i }} in:fresh={{ parted: true }}>
								{#if veil}
									<span class="entry stub"><Veiled {veil} what="album" ids={[album.id]} /></span>
								{:else}
									{@render entry(album)}
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="card empty">No albums yet. Share the first.</p>
				{/if}
			</div>

			<Compose
				bind:this={compose}
				title="Share an album"
				action="New album"
				note="Only {groupName}’s members will see it, here and on Grain."
			>
				{#if space}
					{#key space.did}
						<NewAlbum {space} onmade={made} />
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

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 13em), 1fr));
		gap: 12px;
	}

	.album {
		overflow: hidden;
	}

	.album a,
	.album .entry {
		display: grid;
		height: 100%;
		color: inherit;
		text-decoration: none;
		border-radius: inherit;
	}

	.album:has(a):hover {
		border-color: var(--room);
	}

	.cover {
		position: relative;
		display: block;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		background: var(--bg-secondary);
	}

	.cover :global(.picture) {
		position: absolute;
		inset: 0;
	}

	.none {
		display: grid;
		place-items: center;
		height: 100%;
	}

	/* Over a photo, whatever the palette: white on a dark veil. */
	.warned {
		position: absolute;
		inset: auto 8px 8px;
		padding: 4px 8px;
		color: #fff;
		background: rgb(0 0 0 / 0.66);
		border-radius: var(--radius-control);
		justify-self: start;
	}

	.about {
		display: grid;
		gap: 4px;
		align-content: start;
		padding: 12px 14px 14px;
	}

	.stub {
		padding: 14px;
	}

	.t {
		font-size: 1.08rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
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

	.album-view {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 22);
	}

	.post {
		display: grid;
		gap: 10px;
		padding: 18px 20px;
	}

	.post[data-first] {
		border-color: var(--room);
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

	.warn-gate {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px 16px;
		padding: 14px 18px;
	}

	.shots {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 10em), 1fr));
		gap: 6px;
	}

	.shot {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		padding: 0;
		overflow: hidden;
		background: var(--bg-secondary);
		border: 0;
		border-radius: var(--radius-control);
		cursor: zoom-in;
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

	.context {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 8px;
		margin: 0;
	}

	.link-btn {
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
	}

	.link-btn:hover {
		text-decoration: underline;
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

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 4px 2px 10px;
		background: var(--bg-secondary);
		border: 1px solid var(--border-subtle);
		border-radius: 999px;
	}

	.chip button {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		color: inherit;
		background: none;
		border: 0;
		border-radius: 999px;
		cursor: pointer;
	}

	[data-over] {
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

	/* One column: what you can do about an album comes after it and before the talk about it. */
	@container (max-width: 920px) {
		.photos[data-view='album'] {
			grid-template-columns: minmax(0, 1fr);
			gap: 12px;
		}

		.album-view {
			display: contents;
		}

		.album-view > :global(*),
		.side {
			max-width: calc(var(--cell) * 22);
		}

		.side {
			order: 1;
			position: static;
			max-height: none;
			margin: 0 0 12px;
			padding: 0;
			overflow: visible;
		}

		.talk {
			order: 2;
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
			gap: 8px;
		}

		.about {
			padding: 10px 12px 12px;
		}

		.post {
			padding: 16px;
		}

		.post h2 {
			font-size: 1.3rem;
		}
	}
</style>
