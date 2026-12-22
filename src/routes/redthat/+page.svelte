<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { gate, isAdmin } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { REDTHAT } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, hostOf } from '#lib/data/text.ts';
	import { allIds, anchorOf, idOfAnchor, pathTo, replyTree } from '#lib/forum/tree.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { coverFor, warningNames } from '#lib/labels/labels.ts';
	import LeftOut from '#lib/labels/LeftOut.svelte';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import CommentTree from '#lib/redthat/CommentTree.svelte';
	import {
		byScore,
		commentRecord,
		fits,
		LIMITS,
		ordered,
		refTo,
		SORTS,
		type Comment,
		type Direction,
		type Post
	} from '#lib/redthat/community.ts';
	import Floor, { bones as floorBones } from '#lib/redthat/Floor.svelte';
	import { heatOf, sheetCells, VIEWS } from '#lib/redthat/layout.ts';
	import Ledger, { bones as ledgerBones } from '#lib/redthat/Ledger.svelte';
	import PicturePicker, { type Chosen } from '#lib/redthat/PicturePicker.svelte';
	import Pictures from '#lib/redthat/Pictures.svelte';
	import PostForm from '#lib/redthat/PostForm.svelte';
	import { redthat } from '#lib/redthat/redthat.svelte.ts';
	import { redthatUi as ui } from '#lib/redthat/ui.svelte.ts';
	import { redthatView } from '#lib/redthat/view.svelte.ts';
	import Votes from '#lib/redthat/Votes.svelte';
	import { GROUP_NAME, REPO_URL } from '#lib/site.ts';
	import { roomById } from '#lib/rooms.ts';
	import { land, landing } from '#lib/talk/landing.svelte.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import { people } from '#lib/talk/people.svelte.ts';
	import RichText from '#lib/talk/RichText.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose from '#lib/ui/Compose.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * The group's community on redth.at, for its members: posts
	 * with a title and a link, some words or pictures, voted up or down and
	 * talked over in comments that answer each other. The records are
	 * redth.at's own, kept in the group's redth.at space, so the same posts are
	 * on redth.at for members signed in there, and what is posted there shows
	 * here.
	 *
	 * The posts are laid out one of two ways, which a switch at the end of
	 * the room's tools picks and the browser remembers
	 * (src/lib/redthat/view.svelte.ts): as a floor of tiles, the first in
	 * the order largest (Floor.svelte), or as a ledger, a line to a post
	 * (Ledger.svelte). Either can be put in order by Hot, New or Top, and
	 * narrowed to one of the topics the group has set out. `?post=` in the
	 * address opens a post, so one can be linked to, and `#reply-…` after it
	 * a comment in it.
	 *
	 * The posts have the sheet's whole width, so the form that posts
	 * something is a box the room opens: from the plot at the end of the
	 * floor, from a button over the ledger, and on a phone from the dock.
	 *
	 * Who may read the community is the group's host's to decide, not this
	 * page's: it shows what the space hands back, and says why when it hands
	 * back nothing. The group hides things in it as it does in the rooms, by
	 * labelling them (src/lib/atproto/moderation.svelte.ts).
	 */

	const room = roomById('redthat')!;

	/** No comments at all, for the views to look posts up in before the community is read. */
	const NONE: ReadonlyMap<string, Comment[]> = new Map();

	// The community opens for a member when they come in, and stays open while they are one.
	$effect(() => {
		const session = account.session;
		const allowed = gate(room).kind === 'open';
		untrack(() => void redthat.connect(session, allowed));
	});

	const space = $derived(redthat.space);
	const status = $derived(space?.showing ?? 'opening');
	const community = $derived(space?.community ?? null);
	const posts = $derived(community?.posts ?? []);
	const topics = $derived(community?.topics ?? []);
	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);

	// A topic picked that the group has since taken away goes back to every post.
	const topic = $derived(ui.topic && topics.includes(ui.topic) ? ui.topic : null);
	const inOrder = $derived(ordered(posts, ui.sort, clock.now, topic));

	/** Whether a post goes in the lists: not one the member has chosen, on Bluesky, to leave out for its warnings. */
	const inLists = (post: Post) =>
		!coverFor(post.warnings, labelChoices.viewer, post.repo)?.leaveOut;
	const listed = $derived(inOrder.filter(inLists));

	// How hot each post is beside all the others, whichever topic is picked: what the views tint by.
	const heat = $derived(heatOf(posts.filter(inLists), clock.now));
	const view = $derived(redthatView.current);

	// The post that is open is in the address, so it can be linked to.
	const openId = $derived(page.url.searchParams.get('post'));
	const open = $derived(posts.find((post) => post.id === openId) ?? null);
	const linkTo = (id: string) => resolve(`/redthat?post=${encodeURIComponent(id)}`);

	// Its comments, each under the one it answers, the best-liked first at every level.
	const comments = $derived(
		open ? [...(community?.comments.get(open.id) ?? [])].sort(byScore) : []
	);
	const tree = $derived(replyTree(comments));

	// A post from someone hidden from the member is a stub, with everyone else's comments under it.
	const veil = $derived(open ? hidden.veilOf(open) : null);
	const closed = $derived(veil !== null);

	const titleOf = (post: Post) => {
		const why = hidden.veilOf(post);
		return why ? sayVeiled(why, 'post') : post.title;
	};

	const picturesIn = (post: Post) => (post.embed?.kind === 'images' ? post.embed.images.length : 0);

	// The people in the open post, to list first when someone types @.
	const first = $derived(
		open ? [...new Set([open.by.id, ...comments.map((c) => c.by.id)])].filter(Boolean) : []
	);

	// What stands beside an open post: the others, as Hot puts them.
	const others = $derived(
		open
			? ordered(posts, 'hot', clock.now).filter((post) => post.id !== open.id && inLists(post))
			: []
	);

	/* ── Folding, and a link to one comment (#reply-…) ── */

	const treeIds = $derived(allIds(tree));
	const anyFolded = $derived(treeIds.some((id) => ui.collapsed.has(id)));

	function foldAll() {
		if (anyFolded) for (const id of treeIds) ui.collapsed.delete(id);
		else for (const node of tree) ui.collapsed.add(node.id);
	}

	const target = $derived(page.url.hash ? idOfAnchor(tree, page.url.hash) : null);
	let reached = '';

	$effect(() => {
		const id = target;
		const key = `${openId} ${page.url.hash} ${landing.n}`;
		if (!id || key === reached) return;
		reached = key;
		untrack(() => {
			for (const above of pathTo(tree, id) ?? []) ui.collapsed.delete(above);
			ui.collapsed.delete(id);
		});
		void tick().then(() => {
			const node = document.getElementById(anchorOf(id));
			const card = node?.querySelector<HTMLElement>(':scope > [data-land]') ?? node;
			if (card) void land(card);
		});
	});

	/* ── Writing ── */

	let compose = $state<ReturnType<typeof Compose>>();

	const vote = (post: Post) => (direction: Direction | null) => space!.vote(post, direction);

	/** Back to the list first, where the post goes from; if it can't be deleted it comes back, and the list says why. */
	async function forget(post: Post) {
		await goto(resolve('/redthat'));
		await space?.remove(REDTHAT.collections.post, post.rkey);
	}

	/** What is written to the post itself and not sent yet. */
	const answer = $derived(open ? (ui.drafts.get(open.id) ?? '') : '');
	let pictures = $state<Chosen[]>([]);
	let warnings = $state<string[]>([]);
	let picker = $state<ReturnType<typeof PicturePicker>>();
	let sending = $state(false);
	let problem = $state<string | null>(null);

	// Going to another post starts the pictures afresh. The words are kept for each post, in ui.drafts.
	$effect(() => {
		void openId;
		untrack(() => {
			picker?.clear();
			pictures = [];
			warnings = [];
			problem = null;
		});
	});

	async function comment(event: SubmitEvent) {
		event.preventDefault();
		if (!open || !space || sending) return;
		if ((!answer.trim() && !pictures.length) || !fits(answer, LIMITS.comment)) return;
		sending = true;
		problem = null;
		const post = open;
		// Taken now: by the time the pictures are up, another post may be open, with a form of its own.
		const [text, labels] = [answer, [...warnings]];
		const here = () => page.url.searchParams.get('post') === post.id;
		try {
			const uploaded = pictures.length ? await picker?.upload(space) : [];
			if (!uploaded) {
				// Away from the post, the reason is left for the top of the room to say.
				if (!here()) return;
				problem = space.error ?? 'A picture didn’t upload. Try again in a moment.';
				space.dismiss();
				return;
			}
			const written = await space.write(
				commentRecord({
					root: refTo(post),
					parent: refTo(post),
					text,
					members: people.byHandle,
					pictures: uploaded,
					warnings: labels
				})
			);
			if (!written) {
				if (!here()) return;
				problem = space.error ?? 'That didn’t save. Try again in a moment.';
				space.dismiss();
				return;
			}
			void space.voteUp(written);
			ui.drafts.delete(post.id);
			if (here()) picker?.clear();
			ui.reveal = written.id;
		} finally {
			sending = false;
		}
	}

	/** Open the post just made, unless whoever made it has gone somewhere else while its pictures went up. */
	const posted = (id: string) => {
		compose?.close();
		const atList = page.url.pathname === resolve('/redthat') && !page.url.searchParams.has('post');
		if (atList) goto(linkTo(id));
	};
</script>

<!-- The floor or the ledger. On the dock the two are their pictures alone; the names are still said. -->
{#snippet views()}
	<div class="views switch" role="group" aria-label="Lay the posts out" {@attach thumb}>
		{#each VIEWS as v (v.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={view === v.id}
				title={v.title}
				onclick={() => redthatView.set(v.id)}
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					{#if v.id === 'floor'}
						<path
							d="M2.5 2.5h6.5v6.5H2.5zM11.5 2.5h2v6.5h-2zM2.5 11.5h4v2h-4zM9 11.5h4.5v2H9z"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
							stroke-linejoin="round"
						/>
					{:else}
						<path
							d="M2.5 3.5h11M2.5 8h11M2.5 12.5h11"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
						/>
					{/if}
				</svg>
				<span class="view-name">{v.name}</span>
			</button>
		{/each}
	</div>
{/snippet}

<!-- The button that posts: over the ledger in a wide window, and on the dock on a phone. -->
{#snippet add(words: string)}
	<button
		class="btn add"
		data-size="small"
		data-kind="primary"
		type="button"
		onclick={() => compose?.open()}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.8" />
		</svg>
		<span class="add-word">{words}</span>
	</button>
{/snippet}

{#snippet shared(post: Post)}
	{#if post.embed?.kind === 'images'}
		<Pictures space={space!} pictures={post.embed.images} warnings={post.warnings} />
	{:else if post.embed}
		<a class="shared" href={post.embed.uri} rel="noopener noreferrer" target="_blank">
			{#if post.embed.kind === 'article'}<span class="small muted">An article</span>{/if}
			<strong>{post.embed.title || hostOf(post.embed.uri)}</strong>
			{#if post.embed.description}
				<span class="small">{post.embed.description}</span>
			{/if}
			<span class="small muted">{hostOf(post.embed.uri)}</span>
		</a>
	{/if}
{/snippet}

<RoomShell
	{room}
	title={open ? (veil ? 'A hidden post' : open.title) : room.name}
	opening={status === 'opening'
		? { text: 'Opening the community…', progress: space?.progress }
		: null}
>
	{#snippet bones()}
		{#if openId}
			<div class="redthat" data-view="post">
				<div class="thread">
					<div class="card post" data-first>
						<div class="open">
							<span class="vote votes-gap">
								<i class="bone" data-shape="block" style:--bone-w="24px" style:--bone-h="84px"></i>
							</span>
							<div class="head">
								<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
								<h2><i class="bone" style:--bone-w="68%"></i></h2>
								<div class="by">
									<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
									<i class="bone" style:--bone-w="11em"></i>
								</div>
							</div>
							<div class="said">
								<div>
									<i class="bone"></i>
									<i class="bone" style:--bone-w="94%"></i>
									<i class="bone" style:--bone-w="57%"></i>
								</div>
							</div>
						</div>
					</div>
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h3><i class="bone" style:--bone-w="7em"></i></h3>
				</div>
				<div class="side">
					<section>
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h3><i class="bone" style:--bone-w="7em"></i></h3>
						<ul class="others">
							{#each [78, 60, 86] as w (w)}
								<li>
									<span class="other">
										<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
										<span class="small"><i class="bone" style:--bone-w="9em"></i></span>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				</div>
			</div>
		{:else}
			<div class="redthat">
				<!-- On a phone the order and the switch are on the dock, which waits for the room. -->
				{#if !display.phone}
					<div class="tools">
						<div class="sort">
							{#each SORTS as sort (sort.id)}
								<i class="bone" data-shape="block" style:--bone-w="3.4em" style:--bone-h="32px"></i>
							{/each}
						</div>
						<div class="end">
							<i class="bone" data-shape="block" style:--bone-w="10.5em" style:--bone-h="32px"></i>
						</div>
					</div>
				{/if}
				{#if view === 'ledger'}
					{@render ledgerBones(display.phone)}
				{:else}
					{@render floorBones(
						sheetCells(document.documentElement.clientWidth, display.phone),
						display.phone
					)}
				{/if}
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

	{#if status === 'missing'}
		<div class="card say">
			<h2 class="display">No community to open</h2>
			<p>
				{groupName} hasn’t started its community on redth.at yet, or doesn’t let you read it. Once it
				has, what members post here is shared between them, and on redth.at, and nobody else can read
				it.
			</p>
			{#if isAdmin()}
				<p class="small">
					As an admin, you can start it on redth.at, or make it on canopy.site: it’s a space of the
					type <code>{REDTHAT.type}</code> with the key <code>self</code>, which members may read
					and write. <a href="{REPO_URL}/blob/main/docs/atproto.md">More on the spaces</a>.
				</p>
			{/if}
			<div class="row">
				<a class="btn" href={REDTHAT.page} rel="noopener">The community on redth.at</a>
			</div>
		</div>
	{:else if status === 'denied'}
		<div class="card say">
			<h2 class="display">One more step</h2>
			<p>
				{space?.error ??
					'Your sign-in does not allow the group’s redth.at community yet. Sign out and in again to grant it.'}
			</p>
			<div class="row">
				<button
					class="btn"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.signInAgain()}
				>
					Sign in again
				</button>
			</div>
		</div>
	{:else if openId}
		<div class="redthat" data-view="post">
			<div class="thread">
				{#if open && space}
					{#if veil}
						<article class="card post" data-first data-veiled>
							<Veiled {veil} what="post" ids={[open.id]} />
						</article>
					{:else}
						<article class="card post" data-first>
							<div class="open">
								<div class="vote">
									<Votes tally={open.tally} what="this post" vote={vote(open)} />
								</div>
								<div class="head">
									<h2 class="display">{open.title}</h2>
									<div class="by">
										<Disc author={open.by} size={26} peek /><Byline
											by={open.by}
											at={open.at}
											both
										/>
									</div>
									{#if open.topics.length || (picturesIn(open) && open.warnings.length)}
										<span class="pills">
											{#each open.topics as name (name)}<span class="pill" data-topic>
													{name}
												</span>{/each}
											{#if picturesIn(open) && open.warnings.length}
												<span class="pill" title="Content warning">
													{warningNames(open.warnings)}
												</span>
											{/if}
										</span>
									{/if}
								</div>
								<ModMenu
									class="corner"
									collection={REDTHAT.collections.post}
									id={open.id}
									uri={open.uri}
									by={open.by}
									what="this post"
									link={linkTo(open.id)}
									remove={open.mine ? () => forget(open) : undefined}
								/>
								{#if open.embed || open.text}
									<div class="said">
										{@render shared(open)}
										{#if open.text}<RichText text={open.text} facets={open.facets} />{/if}
									</div>
								{/if}
							</div>
						</article>
					{/if}

					{#key open.id}
						<div class="replies-head">
							<h3>{count(comments.length, 'comment')}</h3>
							{#if comments.length > 1}
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									onclick={foldAll}
								>
									{anyFolded ? 'Expand all' : 'Collapse all'}
								</button>
							{/if}
						</div>
						<CommentTree nodes={tree} post={open} {space} {first} {target} {closed} />
					{/key}

					<div class="card form">
						{#if closed}
							<p class="small muted">
								{veil === 'mute'
									? 'Show the post to comment on it.'
									: 'You can’t comment on this post, because of a block.'}
							</p>
						{:else}
							<form onsubmit={comment}>
								<div class="words">
									<label class="label" for="redthat-comment">Comment on the post</label>
									<MentionField
										id="redthat-comment"
										rows={4}
										maxlength={LIMITS.comment}
										{first}
										bind:value={() => answer, (v) => open && ui.drafts.set(open.id, v)}
									/>
								</div>
								<PicturePicker
									id="redthat-comment-pics"
									max={LIMITS.commentPictures}
									bind:this={picker}
									bind:chosen={pictures}
									bind:warnings
								>
									{#if problem}<p class="small bad" role="alert">{problem}</p>{/if}
									{#snippet send()}
										<button
											class="btn"
											data-kind="primary"
											type="submit"
											disabled={(!answer.trim() && !pictures.length) ||
												!fits(answer, LIMITS.comment) ||
												sending}
										>
											{sending ? 'Posting…' : 'Post comment'}
										</button>
									{/snippet}
								</PicturePicker>
							</form>
						{/if}
					</div>
				{:else}
					<div class="card post">
						<h2>That post is not here</h2>
						<p class="muted">
							Whoever posted it may have deleted it, or the group took it down. Or the community is
							still being read: give it a moment.
						</p>
						<p><a href={resolve('/redthat')}>Every post</a></p>
					</div>
				{/if}
			</div>

			{#if open}
				<aside class="side" {@attach fades}>
					{#if others.length}
						<section aria-labelledby="redthat-others">
							<h3 id="redthat-others">Other posts</h3>
							<ul class="others">
								{#each others.slice(0, 5) as post (post.id)}
									<li>
										<a href={linkTo(post.id)}>
											<span class="t" data-veiled={hidden.veilOf(post) || undefined}>
												{titleOf(post)}
											</span>
											<span class="small muted">
												{count(post.tally.score, 'point')} · {count(post.comments, 'comment')}
											</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
					<div>
						<p class="small">
							<a href={resolve('/redthat')}>Every post ({posts.filter(inLists).length})</a>
						</p>
						<p class="small">
							<a href={REDTHAT.page} rel="noopener">The community on redth.at</a>
						</p>
					</div>
				</aside>
			{/if}
		</div>
	{:else}
		<div class="redthat">
			<section aria-label="Posts">
				<div class="tools">
					<!-- On a phone the order goes to the dock, with the switch and the button that posts. -->
					<DockTools label="redth.at tools">
						<div class="sort switch" role="group" aria-label="Order the posts" {@attach thumb}>
							{#each SORTS as sort (sort.id)}
								<button
									class="btn"
									data-size="small"
									type="button"
									aria-pressed={ui.sort === sort.id}
									onclick={() => (ui.sort = sort.id)}
								>
									{sort.name}
								</button>
							{/each}
						</div>
						{#if display.phone}
							<div class="end">
								{@render views()}
								{@render add('Post')}
							</div>
						{/if}
					</DockTools>
					{#if topics.length}
						<!-- Only the posts under one topic; pressing it again shows every post, as the directory's filters do. -->
						<div class="topics" role="group" aria-label="Only the posts under a topic">
							{#each topics as name (name)}
								<button
									class="btn"
									data-size="small"
									type="button"
									aria-pressed={topic === name}
									title={topic === name ? 'Show every topic' : `Only posts under ${name}`}
									onclick={() => (ui.topic = topic === name ? null : name)}
								>
									{name}
								</button>
							{/each}
						</div>
					{/if}
					<!-- The switch is last, so it stays where it is from one view to the other. The floor posts from its plot. -->
					{#if !display.phone}
						<div class="end">
							{#if view === 'ledger'}{@render add('Post something')}{/if}
							{@render views()}
						</div>
					{/if}
				</div>

				{#if !inOrder.length}
					<p class="card empty">
						{topic
							? `Nothing’s been posted under ${topic} yet.`
							: 'Nothing’s been posted yet. Share a link, a picture or a thought for the others to vote on and talk over.'}
					</p>
				{/if}

				{#if view === 'ledger'}
					{#if listed.length}
						<Ledger posts={listed} comments={community?.comments ?? NONE} {heat} {linkTo} {vote} />
					{/if}
				{:else if listed.length || !display.phone}
					<Floor
						posts={listed}
						comments={community?.comments ?? NONE}
						{heat}
						{linkTo}
						{vote}
						onpost={() => compose?.open()}
					/>
				{/if}

				<LeftOut n={inOrder.length - listed.length} what="post" />

				<p class="small elsewhere">
					<a href={REDTHAT.page} rel="noopener">The community on redth.at</a>
					{#if store.db.threads.length}
						· <a href={resolve('/forum')}>
							{count(store.db.threads.length, 'thread')} from the old forum
						</a>
					{/if}
				</p>
			</section>

			<Compose
				bind:this={compose}
				title="Post something"
				action="Post"
				button={false}
				aside={false}
				note="Only {groupName}’s members will see it, here and on redth.at."
			>
				{#if space}
					{#key space.did}
						<PostForm {space} {topics} {topic} {posted} />
					{/key}
				{/if}
			</Compose>
		</div>
	{/if}
</RoomShell>

<style>
	/* The posts have the sheet's whole width. An open post has its thread, and the other posts beside it. */
	.redthat {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	.redthat[data-view='post'] {
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
	}

	/*
	 * The order, the topics when the group has set some out, and at the far
	 * end the switch between the floor and the ledger: a cell above the
	 * posts, so the posts start on one of the paper's lines.
	 */
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: start;
		column-gap: 16px;
	}

	.sort,
	.views,
	.end {
		display: flex;
		gap: 4px;
		height: var(--cell);
		align-items: start;
	}

	.end {
		gap: 8px;
		margin-left: auto;
	}

	.views .btn {
		gap: 6px;
		padding-inline: 9px;
	}

	.topics {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding-bottom: 8px;
	}

	/* An open post not yet read keeps the place its votes would take. */
	.votes-gap {
		display: grid;
		justify-items: center;
		width: 48px;
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		color: var(--text-primary);
		overflow-wrap: anywhere;
	}

	/* A title not yet read still takes the line a title does. */
	span.t {
		width: 100%;
	}

	.t[data-veiled] {
		font-size: 0.95rem;
		font-weight: 400;
		color: var(--text-tertiary);
	}

	.pills {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.pill[data-topic] {
		color: var(--text-primary);
		border-color: var(--room);
	}

	.empty {
		margin-bottom: 8px;
		padding: 14px 18px;
	}

	.elsewhere {
		margin: 12px 0 0;
	}

	.say {
		display: grid;
		gap: 12px;
		max-width: 560px;
		padding: 20px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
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

	.bad {
		margin: 0;
		color: var(--danger);
	}

	.form {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	form {
		display: grid;
		gap: 12px;
	}

	.words {
		display: grid;
		gap: 6px;
	}

	.words .label {
		margin: 0;
	}

	.thread {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
	}

	.post {
		display: grid;
		gap: 12px;
		padding: 18px 20px 18px 14px;
	}

	.post[data-first] {
		border-color: var(--room);
	}

	.post[data-veiled] {
		padding: 14px 20px;
		background: transparent;
		border-style: dashed;
	}

	/*
	 * The votes down the side, and beside them the title, who posted it, and then what it says, as
	 * close under that as anywhere: the votes stand beside all of it, and don't push the words down.
	 * The "…" has the corner to itself.
	 */
	.open {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-rows: auto 1fr;
		gap: 14px 16px;
	}

	.vote {
		grid-row: 1 / -1;
	}

	.open :global(.corner) {
		margin: -6px -10px 0 -6px;
	}

	.said {
		display: grid;
		grid-column: 2 / -1;
		gap: 12px;
		align-content: start;
	}

	.head {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
		align-content: start;
	}

	.post h2 {
		font-size: 1.5rem;
		overflow-wrap: anywhere;
	}

	/* On a phone the handle goes on a second line beside the disc, and doesn't go under it. */
	.by {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.shared {
		display: grid;
		gap: 4px;
		max-width: 560px;
		padding: 12px 14px;
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
		background: var(--bg-secondary);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.shared:hover {
		border-color: var(--room);
	}

	.replies-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 8px;
	}

	.replies-head .btn {
		margin-right: -10px;
	}

	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: calc(var(--cell) * 0.5);
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	.side section {
		display: grid;
		gap: 12px;
	}

	.side h3,
	.side p {
		margin: 0 0 0 10px;
	}

	.others {
		display: grid;
		gap: 2px;
	}

	.others a,
	.others .other {
		display: grid;
		gap: 2px;
		padding: 8px 10px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.others a:hover {
		background: var(--bg-secondary);
	}

	.others .t {
		display: -webkit-box;
		font-size: 0.96rem;
		font-weight: 600;
		line-height: 1.3;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.side p a {
		display: inline-block;
		padding-block: 4px;
	}

	@container (max-width: 920px) {
		.redthat[data-view='post'] {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		.side {
			position: static;
			max-width: calc(var(--cell) * 18);
			max-height: none;
			margin: 0;
			padding: 0;
			overflow: visible;
		}
	}

	@media (max-width: 760px) {
		.redthat[data-view='post'] {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		/* On the dock: the order at one end, and at the other the switch and the button that posts. */
		.sort,
		.views,
		.end {
			height: auto;
		}

		/* The dock has room for the two pictures and not their names, which are still said. */
		.view-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.topics {
			padding-bottom: 12px;
		}

		.post {
			padding: 14px 14px 16px 12px;
		}

		/* A phone gives the words the whole width, under the votes. */
		.open {
			column-gap: 12px;
		}

		.vote {
			grid-row: 1;
		}

		.said {
			grid-column: 1 / -1;
		}

		.post h2 {
			font-size: 1.3rem;
		}
	}

	/* The narrowest phones have room for the plus alone on the button that posts; its word is still said. */
	@media (max-width: 359px) {
		.add-word {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.add {
			padding-inline: 8px;
		}
	}
</style>
