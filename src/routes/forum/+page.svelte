<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import type { Author, Thread } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { land, landing } from '#lib/talk/landing.svelte.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import PinIcon from '#lib/talk/PinIcon.svelte';
	import { pinLine, pinnedFirst, pinsOn } from '#lib/talk/pins.ts';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import ReplyTree from '#lib/forum/ReplyTree.svelte';
	import RichText from '#lib/talk/RichText.svelte';
	import { replyHref, threadHref } from '#lib/talk/spots.ts';
	import { allIds, anchorOf, idOfAnchor, pathTo, replyTree } from '#lib/forum/tree.ts';
	import { forumUi } from '#lib/forum/ui.svelte.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { roomById } from '#lib/rooms.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fresh, moved } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('forum')!;

	/*
	 * What the group has pinned (src/lib/talk/pins.ts): threads go to the top
	 * of the list, and replies to a thread, with what is under them, to the
	 * top of its replies. The latest pinned goes first, and a pin for a set
	 * time comes down by itself.
	 */
	const pins = $derived(store.shared?.pins ?? []);
	const threadPins = $derived(pinsOn(pins, 'thread'));

	// The thread that is open is in the address, so a thread can be linked to.
	const openId = $derived(page.url.searchParams.get('thread'));
	const open = $derived(store.db.threads.find((thread) => thread.id === openId) ?? null);
	const replies = $derived(
		open
			? store.db.replies.filter((reply) => reply.thread === open.id).sort((a, b) => a.at - b.at)
			: []
	);
	// Each reply under the one it answers (src/lib/forum/tree.ts).
	const tree = $derived(replyTree(replies));

	// A thread started by someone hidden from the member is a stub, with everyone else's replies
	// under it (src/lib/blocks). Under a block the member can't reply in it; under a mute, once shown.
	const veil = $derived(open ? hidden.veilOf(open) : null);
	const closed = $derived(veil !== null);

	/** What a thread is called in a list: its title, or what its stub says. */
	const titleOf = (thread: Thread) => {
		const why = hidden.veilOf(thread);
		return why ? sayVeiled(why, 'thread') : thread.title;
	};

	// Only a reply to the thread itself can be pinned to the top: one deeper stays with what it answers.
	const replyPins = $derived(
		new Map(
			[...pinsOn(pins, 'reply')].filter(([id]) => tree.some((node) => node.id === id && node.reply))
		)
	);
	const shownTree = $derived(pinnedFirst(tree, (node) => node.id, replyPins));

	// Threads by what happened last in them, newest first, after whatever is pinned.
	const threads = $derived(
		pinnedFirst(
			store.db.threads
				.map((thread) => {
					const theirs = store.db.replies.filter((reply) => reply.thread === thread.id);
					return {
						thread,
						replies: theirs.length,
						last: Math.max(thread.at, ...theirs.map((reply) => reply.at)),
						pin: threadPins.get(thread.id) ?? null
					};
				})
				.sort((a, b) => b.last - a.last),
			({ thread }) => thread.id,
			threadPins
		)
	);
	const openPin = $derived(open ? (threadPins.get(open.id) ?? null) : null);

	const linkTo = (id: string) => resolve(`/forum?thread=${encodeURIComponent(id)}`);

	// Everyone who has written in the open thread: whoever started it, then the rest in the order they joined.
	const voices = $derived.by(() => {
		if (!open) return [];
		const seen = new Map<string, { by: Author; started: boolean; replies: number }>();
		// Nobody hidden is named here, by what they started or what they said.
		if (!veil) seen.set(open.by.id, { by: open.by, started: true, replies: 0 });
		for (const reply of replies) {
			if (hidden.veilOf(reply)) continue;
			const { by } = reply;
			const one = seen.get(by.id) ?? { by, started: false, replies: 0 };
			one.replies += 1;
			seen.set(by.id, one);
		}
		return [...seen.values()];
	});

	// What stands beside an open thread: the other threads, as far as a short list goes.
	const SHOWN = { voices: 6, others: 5 };
	const others = $derived(threads.filter(({ thread }) => thread.id !== openId));

	// The people in the thread, to list first when someone types @.
	const first = $derived(voices.map((voice) => voice.by.id));

	/* ── Folding ── */

	const treeIds = $derived(allIds(tree));
	const anyFolded = $derived(treeIds.some((id) => forumUi.collapsed.has(id)));

	/** Fold every reply to the thread away, with what is under each; or, with any folded, open them all. */
	function foldAll() {
		if (anyFolded) for (const id of treeIds) forumUi.collapsed.delete(id);
		else for (const node of tree) forumUi.collapsed.add(node.id);
	}

	/* ── A link to one reply (#reply-…), as notifications and Copy link give ── */

	const target = $derived(page.url.hash ? idOfAnchor(tree, page.url.hash) : null);
	/** The thread, anchor and press last gone to, so a reply is brought into view once for each. */
	let reached = '';

	// What it is under is opened, and it is brought into view and lit (src/lib/talk/landing.svelte.ts):
	// on arriving, once the rooms are read, and each time a link to it is pressed.
	$effect(() => {
		const id = target;
		const key = `${openId} ${page.url.hash} ${landing.n}`;
		if (!id || key === reached) return;
		reached = key;
		untrack(() => {
			for (const above of pathTo(tree, id) ?? []) forumUi.collapsed.delete(above);
			forumUi.collapsed.delete(id);
		});
		void tick().then(() => {
			const node = document.getElementById(anchorOf(id));
			const card = node?.querySelector<HTMLElement>(':scope > [data-land]') ?? node;
			if (card) void land(card);
		});
	});

	let title = $state('');
	let body = $state('');
	/** What is written to the thread itself and not sent yet; replies to replies keep their own. */
	const answer = $derived(open ? (forumUi.drafts.get(open.id) ?? '') : '');

	function start(event: SubmitEvent) {
		event.preventDefault();
		const id = store.startThread(title, body);
		if (!id) return;
		title = body = '';
		goto(linkTo(id));
	}

	// The reply that was sent last, so the button can say whether it is still on its way.
	let sent = $state<string | null>(null);

	function reply(event: SubmitEvent) {
		event.preventDefault();
		if (!open) return;
		const id = store.reply(open.id, answer);
		if (!id) return;
		sent = id;
		forumUi.drafts.delete(open.id);
	}
</script>

<RoomShell {room} title={open ? (veil ? 'A hidden thread' : open.title) : room.name}>
	{#snippet bones()}
		{#if openId}
			<div class="forum" data-view="thread">
				<div class="thread">
					<div class="card post" data-first>
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h2><i class="bone" style:--bone-w="68%"></i></h2>
						<div class="by">
							<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
							<i class="bone" style:--bone-w="11em"></i>
						</div>
						<div>
							<i class="bone"></i>
							<i class="bone" style:--bone-w="94%"></i>
							<i class="bone" style:--bone-w="57%"></i>
						</div>
					</div>
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h3><i class="bone" style:--bone-w="5em"></i></h3>
					{#each [[88, 46], [72]] as lines, i (i)}
						<div class="card post">
							<div class="by">
								<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
								<i class="bone" style:--bone-w="{i ? 9 : 12}em"></i>
							</div>
							<div>
								{#each lines as w (w)}
									<i class="bone" style:--bone-w="{w}%"></i>
								{/each}
							</div>
						</div>
					{/each}
				</div>
				<div class="side">
					<section>
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h3><i class="bone" style:--bone-w="7.5em"></i></h3>
						<ul class="others">
							{#each [78, 60, 86] as w (w)}
								<li>
									<span class="other">
										<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
										<span class="small"><i class="bone" style:--bone-w="8em"></i></span>
									</span>
								</li>
							{/each}
						</ul>
					</section>
				</div>
			</div>
		{:else}
			<div class="forum">
				<ul class="list">
					{#each [52, 74, 38, 63, 46] as w (w)}
						<li class="card">
							<span class="entry">
								<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
								<span class="meta">
									<i class="bone" style:--bone-w="10em"></i>
									<i class="bone" data-shape="block" style:--bone-w="4.5em" style:--bone-h="22px"
									></i>
								</span>
							</span>
						</li>
					{/each}
				</ul>
				{@render composeBones()}
			</div>
		{/if}
	{/snippet}

	{#if openId}
		<div class="forum" data-view="thread">
			<div class="thread">
				{#if open}
					{#if veil}
						<article class="card post" data-first data-veiled>
							{#if openPin}
								<p class="pinned small"><PinIcon size={13} />{pinLine(openPin, clock.now)}</p>
							{/if}
							<Veiled {veil} what="thread" ids={[open.id]} />
						</article>
					{:else}
						<article class="card post" data-first>
							{#if openPin}
								<p class="pinned small"><PinIcon size={13} />{pinLine(openPin, clock.now)}</p>
							{/if}
							<h2 class="display">{open.title}</h2>
							<div class="by">
								<Disc author={open.by} size={26} peek /><Byline by={open.by} at={open.at} />
								<ModMenu
									class="by-more"
									collection={COLLECTIONS.thread}
									id={open.id}
									by={open.by}
									what="this thread"
									link={threadHref(open.id)}
									pinnable
								/>
							</div>
							<RichText text={open.body} />
							<Reactions on="thread" id={open.id} what="this thread" add={false} />
							{#if store.me && !store.sending(open.id)}
								<div class="acts">
									<ReactButton on="thread" id={open.id} what="this thread" label />
								</div>
							{/if}
						</article>
					{/if}

					<!-- A reply that turns up while the thread is open opens its own space and is tinted for a
					     moment, and the count rolls up to take it in. Going to another thread starts both
					     again, so its replies are not new and its count is not a change. -->
					{#key open.id}
						<div class="replies-head">
							<h3><Roll value={replies.length} /> {replies.length === 1 ? 'reply' : 'replies'}</h3>
							{#if replies.length > 1}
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
						<ReplyTree
							nodes={shownTree}
							post={(body, parent) => store.reply(open.id, body, parent)}
							link={(id) => replyHref(open.id, id)}
							ui={forumUi}
							{first}
							{target}
							pins={replyPins}
							pinnable
							{closed}
						/>
					{/key}

					<div class="card form">
						{#if closed}
							<p class="small muted">
								{veil === 'mute'
									? 'Show the thread to reply in it.'
									: 'You can’t reply in this thread, because of a block.'}
							</p>
						{:else if store.me}
							<form onsubmit={reply}>
								<label class="label" for="forum-reply">
									Reply to the thread as {store.me.name}
								</label>
								<MentionField
									id="forum-reply"
									rows={4}
									required
									{first}
									bind:value={() => answer, (v) => open && forumUi.drafts.set(open.id, v)}
								/>
								<BusyButton
									label="Post reply"
									doing="Posting"
									done="Posted"
									busy={store.sending(sent)}
									ok={replies.some((r) => r.id === sent)}
									data-kind="primary"
									type="submit"
									disabled={!answer.trim()}
								/>
							</form>
						{/if}
					</div>
				{:else}
					<div class="card post">
						<h2>That thread is not here</h2>
						<p class="muted">
							It may have been deleted by whoever started it, or taken down by the group.
						</p>
					</div>
				{/if}
			</div>

			{#if voices.length || others.length}
				<aside class="side" {@attach fades}>
					{#if voices.length}
						<section class="in" aria-labelledby="forum-in">
							<h3 id="forum-in">In this thread</h3>
							<ul class="voices">
								{#each voices.slice(0, SHOWN.voices) as voice (voice.by.id)}
									<li>
										<PeekButton class="voice" did={voice.by.id} name={voice.by.name}>
											<Disc author={voice.by} size={26} />
											<span class="who name">{voice.by.name}</span>
										</PeekButton>
										<span class="small muted">
											{#if voice.started}
												started it{#if voice.replies}, {count(
														voice.replies,
														'reply',
														'replies'
													)}{/if}
											{:else}
												{count(voice.replies, 'reply', 'replies')}
											{/if}
										</span>
									</li>
								{/each}
							</ul>
							{#if voices.length > SHOWN.voices}
								<p class="small muted">And {count(voices.length - SHOWN.voices, 'other')}.</p>
							{/if}
						</section>
					{/if}

					{#if others.length}
						<section aria-labelledby="forum-others">
							<h3 id="forum-others">Other threads</h3>
							<ul class="others">
								{#each others.slice(0, SHOWN.others) as { thread, replies: n, last, pin } (thread.id)}
									<li>
										<a href={linkTo(thread.id)}>
											<span class="t" data-veiled={hidden.veilOf(thread) || undefined}>
												{#if pin}<PinIcon class="t-pin" size={13} /><span class="sr-only">
														Pinned:
													</span>{/if}{titleOf(thread)}
											</span>
											<span class="small muted">
												{count(n, 'reply', 'replies')} · {timeAgo(last, clock.now)}
											</span>
										</a>
									</li>
								{/each}
							</ul>
							{#if others.length > SHOWN.others}
								<p class="small">
									<a href={resolve('/forum')}>All {count(threads.length, 'thread')}</a>
								</p>
							{/if}
						</section>
					{/if}
				</aside>
			{/if}
		</div>
	{:else}
		<div class="forum">
			<section aria-label="Threads">
				<ul class="list">
					<!-- A thread someone has just written in goes up to the top, and the rest part for a new one. -->
					{#each threads as { thread, replies: n, last, pin }, i (thread.id)}
						<li
							class="card"
							data-pinned={pin ? true : undefined}
							animate:moved={{ i }}
							in:fresh={{ parted: true }}
						>
							<a href={linkTo(thread.id)}>
								{#if pin}
									<span class="pinned small"><PinIcon size={13} />{pinLine(pin, clock.now)}</span>
								{/if}
								<span class="t" data-veiled={hidden.veilOf(thread) || undefined}>
									{titleOf(thread)}
								</span>
								<span class="meta">
									{#if hidden.veilOf(thread)}
										<span class="small muted">{timeAgo(last, clock.now)}</span>
									{:else}
										<Byline by={thread.by} at={last} peek={false} />
									{/if}
									<span class="pill"><Roll value={n} /> {n === 1 ? 'reply' : 'replies'}</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>

			<Compose title="Start a thread" action="New thread">
				{#if store.me}
					<form onsubmit={start}>
						<div>
							<label class="label" for="forum-title">Title</label>
							<input id="forum-title" class="field" maxlength="140" bind:value={title} required />
						</div>
						<div>
							<label class="label" for="forum-body">What is on your mind?</label>
							<MentionField id="forum-body" rows={6} required bind:value={body} />
						</div>
						<button
							class="btn"
							data-kind="primary"
							type="submit"
							disabled={!title.trim() || !body.trim()}
						>
							Post thread
						</button>
					</form>
				{/if}
			</Compose>
		</div>
	{/if}
</RoomShell>

<style>
	.forum {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.list a,
	.list .entry {
		display: grid;
		gap: 6px;
		padding: 14px 18px;
		color: inherit;
		text-decoration: none;
		border-radius: inherit;
	}

	.list .card:has(a):hover {
		border-color: var(--room);
	}

	/* A pinned thread, edged in the room's colour, with what pins it over its title. */
	.list .card[data-pinned] {
		border-color: color-mix(in srgb, var(--room) 55%, var(--border-medium));
	}

	.pinned {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.pinned :global(svg) {
		flex: none;
		color: var(--room);
	}

	.others :global(.t-pin) {
		margin-right: 5px;
		color: var(--room);
		vertical-align: -1px;
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	/* A thread hidden from the member: what its stub says, quietly. */
	.t[data-veiled] {
		font-size: 0.95rem;
		font-weight: 400;
		color: var(--text-tertiary);
	}

	.post[data-veiled] {
		padding-block: 14px;
		background: transparent;
		border-style: dashed;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
	}

	.form {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	form > div {
		width: 100%;
	}

	.thread {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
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
		align-items: center;
		gap: 10px;
	}

	.by :global(.by-more) {
		margin-left: auto;
	}

	/* What can be done to the thread: for now, reacting to it. */
	.acts {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: -4px 0 -6px -8px;
	}

	/* The heading over the replies, in the bones; the real one sits in .replies-head. */
	.thread > h3 {
		margin-top: 8px;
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

	/* Beside an open thread: who is in it and where else to go. It stays in view down a long thread. */
	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: calc(var(--cell) * 0.75);
		/* In a short window it scrolls by itself, with room left for the ring round a link in it. */
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	.side section {
		display: grid;
		gap: 12px;
	}

	/* Everything in the column lines up with the words in the links, which are set in a little. */
	.side h3,
	.side p {
		margin: 0 0 0 10px;
	}

	.voices {
		display: grid;
		gap: 8px;
		padding-left: 10px;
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

	.voices .small {
		white-space: nowrap;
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

	/* The way to the rest of them is a line of its own, tall enough to press. */
	.side p a {
		display: inline-block;
		padding-block: 6px;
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

	/* Too narrow for two columns that can both be read: the other threads go under the thread. */
	@container (max-width: 920px) {
		.forum[data-view='thread'] {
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

		/* Whoever is in the thread has just been read, above. */
		.side .in {
			display: none;
		}
	}

	@media (max-width: 760px) {
		.forum {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
			/* Room for the button that starts a thread, so it never sits on the last one. */
			padding-bottom: 56px;
		}

		/* An open thread has no such button. */
		.forum[data-view='thread'] {
			gap: 24px;
			padding-bottom: 0;
		}

		.list a,
		.list .entry {
			padding: 14px 16px;
		}

		.post {
			padding: 16px;
		}

		.post h2 {
			font-size: 1.3rem;
		}
	}
</style>
