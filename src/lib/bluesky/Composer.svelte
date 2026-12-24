<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { account } from '#lib/atproto/account.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { composer, slotOf, type Intent } from './composer.svelte.ts';
	import { dropDraft, keepDraft, readDraft, type StoredDraft } from './drafts.ts';
	import {
		canStillEdit,
		EDIT_OFFER_MS,
		editChanges,
		editedRecord,
		openForEdit,
		type Opened
	} from './edit.ts';
	import Embedded from './Embedded.svelte';
	import PostEditor from './PostEditor.svelte';
	import { PostState } from './post-state.svelte.ts';
	import {
		browserLanguages,
		deletePosts,
		editPost,
		MAX_THREAD,
		NeedsPermission,
		postProblem,
		postUrl,
		readOwnPost,
		type PostDraft,
		type Posted,
		type PostRecord
	} from './post.ts';
	import { loadTarget } from './previews.ts';
	import {
		fetchPosts,
		fetchReplyContext,
		type Gate,
		type ReplyContext,
		type ShownPost
	} from './remote.ts';
	import { afterFailure, isOver, landed, sendOnce, type Phase } from './sending.ts';

	/**
	 * Writing for Bluesky, in a sheet over the page: a post, a thread of them,
	 * a reply, a quote, or an edit of a post already up (composer.svelte.ts
	 * says how each is opened). After posting, it offers to see the post,
	 * edit it while Bluesky still takes an edit, or delete it.
	 *
	 * Its heading says whose account the post goes to. Each post is a box of
	 * its own (PostEditor.svelte), and one row under them adds to the thread,
	 * picks the language, discards and posts.
	 *
	 * In a wide window it hangs under the tools; on a phone it hangs from the top
	 * of the screen, so the keyboard comes up under it.
	 */

	const uid = $props.id();

	let dialog = $state<HTMLDialogElement>();
	let editors = $state<(ReturnType<typeof PostEditor> | undefined)[]>([]);

	let posts = $state<PostState[]>([]);
	/** Handles looked up, in lower case: a DID, or null when nobody was found. */
	const dids = new SvelteMap<string, string | null>();

	/** The account and slot whose draft is open. */
	let owner = $state<string | null>(null);
	let slot = $state<string | null>(null);
	let token = 0;

	type Editing = {
		uri: string;
		cid: string;
		record: PostRecord;
		opened: Opened;
		/** When the edit window started, as near as can be told. */
		since: string;
	};

	let context = $state.raw<ReplyContext | null>(null);
	let editing = $state.raw<Editing | null>(null);
	/** The post being quoted, as first found: put back by Discard. */
	let quoted = $state.raw<ShownPost | null>(null);

	let phase = $state<Phase>({ kind: 'writing' });
	const sending = $derived(phase.kind === 'sending');
	const writing = $derived(phase.kind === 'writing' || phase.kind === 'failed' || sending);
	/** Whether what is under way is a look for an earlier try, before letting go of a draft. */
	let checking = $state(false);

	const languages = browserLanguages();
	let lang = $state(languages[0]);
	const languageName = (code: string) => {
		try {
			return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
		} catch {
			return code;
		}
	};

	const me = $derived(account.did ? profiles.get(account.did) : undefined);

	/** The time, kept current while something depends on it (an edit's window). */
	let now = $state(Date.now());
	$effect(() => {
		if (!composer.open || (!editing && phase.kind !== 'done')) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	const clock = (ms: number) => {
		const s = Math.max(0, Math.ceil(ms / 1000));
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};

	/* ── What it was opened for ── */

	$effect(() => {
		void composer.asked;
		const intent = composer.intent;
		const did = account.did;
		untrack(() => void begin(intent, did));
	});

	/** Words for why a post couldn't be opened. */
	class Blocked extends Error {}

	async function begin(intent: Intent, did: string | null) {
		if (!did || sending) return;
		const next = slotOf(intent);
		// Asked again for what is open: carry on with it.
		if (did === owner && next === slot && !isOver(phase)) return;
		const mine = ++token;
		await flush();
		owner = did;
		slot = next;
		clear();
		phase = { kind: 'loading' };
		try {
			const [draft, made] = await Promise.all([readDraft(did, next), open(intent, did)]);
			if (mine !== token) return;
			fill(intent, draft, made);
			phase = { kind: 'writing' };
			if (composer.open) void editors[0]?.focus();
		} catch (e) {
			if (mine !== token) return;
			console.warn('Composer', e);
			phase = {
				kind: 'blocked',
				error:
					e instanceof Blocked || (e instanceof Error && intent.kind === 'edit')
						? e.message
						: 'That post could not be found just now. Try again in a moment.'
			};
		}
	}

	type Made = { context?: ReplyContext; quoted?: ShownPost; editing?: Editing; thumbs?: string[] };

	async function open(intent: Intent, did: string): Promise<Made> {
		if (intent.kind === 'new') return {};
		if (intent.kind === 'reply') {
			const got = await fetchReplyContext(intent.uri);
			if (!got) throw new Blocked('That post could not be found, so it can’t be replied to here.');
			return { context: got };
		}
		if (intent.kind === 'quote') {
			const got = (await fetchPosts([intent.uri])).get(intent.uri);
			if (!got) throw new Blocked('That post could not be found, so it can’t be quoted here.');
			return { quoted: got };
		}
		const session = account.session;
		if (!session) throw new Blocked('Sign in to edit your posts.');
		const [own, shown] = await Promise.all([
			readOwnPost(session, did, intent.uri),
			fetchPosts([intent.uri]).then(
				(got) => got.get(intent.uri) ?? null,
				() => null
			)
		]);
		if (shown?.editedAt) {
			throw new Blocked(
				'This post has been edited once already. Bluesky shows one edit for each post, so another wouldn’t be seen.'
			);
		}
		const since = shown?.indexedAt || own.record.createdAt;
		if (!canStillEdit(since)) {
			throw new Blocked(
				'Bluesky shows an edit only within five minutes of a post going up, and that time has passed for this one.'
			);
		}
		const opened = openForEdit(own.record);
		if ('error' in opened) throw new Blocked(opened.error);
		return {
			editing: { uri: own.uri, cid: own.cid, record: own.record, opened, since },
			thumbs: shown?.images.map((image) => image.thumb) ?? []
		};
	}

	function fill(intent: Intent, draft: StoredDraft | null, made: Made) {
		context = made.context ?? null;
		quoted = made.quoted ?? null;
		editing = made.editing ?? null;
		held = draft?.rkeys ?? [];
		if (draft?.lang && languages.includes(draft.lang)) lang = draft.lang;
		if (editing) {
			for (const [handle, did] of editing.opened.dids) dids.set(handle, did);
			const kept = draft?.posts[0];
			const post = new PostState({
				text: kept?.text ?? editing.opened.raw,
				pictures: editing.opened.alts.map((alt, i) => ({
					blob: null,
					alt: kept?.pictures[i]?.alt ?? alt,
					width: 0,
					height: 0
				})),
				labels: [],
				dismissed: []
			});
			post.pictures.forEach((picture, i) => (picture.url = made.thumbs?.[i] ?? ''));
			posts = [post];
			return;
		}
		posts = draft?.posts.length ? draft.posts.map((p) => new PostState(p)) : [new PostState()];
		if (intent.kind === 'quote' && draft?.quoting !== false) posts[0].quote = quoted;
	}

	function clear() {
		for (const post of posts) post.release();
		posts = [];
		editors = [];
		context = null;
		editing = null;
		quoted = null;
		held = [];
	}

	/* ── The draft ── */

	/** The record keys the draft was last sent under, while it may have posts under them (sending.ts). */
	let held: readonly string[] = [];

	const snapshot = (): StoredDraft => ({
		posts: posts.map((post) => post.stored()),
		lang,
		quoting: !!posts[0]?.quote,
		rkeys: [...held]
	});

	$effect(() => {
		if (!owner || !slot || (phase.kind !== 'writing' && phase.kind !== 'failed')) return;
		const [did, at, draft, opened] = [owner, slot, snapshot(), editing?.opened];
		const timer = setTimeout(() => void keepDraft(did, at, draft, opened), 400);
		return () => clearTimeout(timer);
	});

	async function flush() {
		if (!owner || !slot || (phase.kind !== 'writing' && phase.kind !== 'failed')) return;
		await keepDraft(owner, slot, snapshot(), editing?.opened);
	}

	/* ── Open and shut ── */

	$effect(() => {
		if (!dialog) return;
		if (composer.open && !dialog.open) {
			dialog.showModal();
			if (phase.kind === 'writing' || phase.kind === 'failed') void editors[0]?.focus();
		} else if (!composer.open && dialog.open) {
			dialog.close();
			untrack(() => void flush());
		}
	});

	$effect(() => {
		if (account.status !== 'in') untrack(() => composer.hide());
	});

	let downOnVeil = false;

	/* ── The thread ── */

	async function addPost() {
		if (posts.length >= MAX_THREAD) return;
		posts.push(new PostState());
		await tick();
		void editors[posts.length - 1]?.focus();
	}

	async function removePost(index: number) {
		posts[index]?.release();
		posts.splice(index, 1);
		editors.splice(index, 1);
		await tick();
		void editors[Math.max(0, index - 1)]?.focus();
	}

	const hasWords = $derived(posts.some((p) => p.text.trim() || p.pictures.length));

	/* ── A reply: who may reply there ── */

	const RULE_WORDS: Record<Gate['rules'][number], string> = {
		mention: 'people its first post mentions',
		following: 'people its author follows',
		follower: 'people who follow its author',
		list: 'people on lists its author chose'
	};

	const gate = $derived(context?.gate && context.rootAuthor !== account.did ? context.gate : null);
	const gateShut = $derived(!!gate && gate.rules.length === 0);
	const gateWords = $derived(
		gate
			? new Intl.ListFormat('en', { type: 'disjunction' }).format(
					gate.rules.map((rule) => RULE_WORDS[rule])
				)
			: ''
	);

	/* ── An edit ── */

	const editLeft = $derived(editing ? Date.parse(editing.since) + EDIT_OFFER_MS - now : 0);
	const editChanged = $derived(!!editing && !!posts[0] && editChanges(editing.opened, posts[0]));
	const editResult = $derived(
		editing && posts[0]
			? editedRecord(editing.record, {
					raw: posts[0].text,
					dids: editing.opened.dids,
					alts: posts[0].pictures.map((p) => p.alt)
				})
			: null
	);
	const editError = $derived(
		editChanged && editResult && 'error' in editResult ? editResult.error : null
	);

	/* ── Sending ── */

	const canSend = $derived(
		(phase.kind === 'writing' || phase.kind === 'failed') &&
			account.posting !== 'no' &&
			(editing ? editChanged && !editError && editLeft > 0 : hasWords && !gateShut)
	);

	const strong = (ref: { uri: string; cid: string }) => ({ uri: ref.uri, cid: ref.cid });

	const shallow = (post: PostState): PostDraft => ({
		raw: post.text,
		images: post.pictures.flatMap((p) =>
			p.blob ? [{ blob: p.blob, alt: p.alt.trim(), width: p.width, height: p.height }] : []
		),
		card: null,
		record: post.quote ? strong(post.quote) : null,
		labels: post.pictures.length ? [...post.labels] : []
	});

	async function send() {
		if (!canSend) return;
		if (editing) return saveEdit(editing);
		const intent = composer.intent;
		const session = account.session;
		const repo = account.did;
		const at = slot;
		if (!session || !repo || !at) return;
		const count = posts.length;
		for (let i = 0; i < count; i++) {
			const problem = postProblem(shallow(posts[i]), i, count);
			if (problem) {
				phase = { kind: 'failed', error: problem };
				void editors[i]?.focus();
				return;
			}
		}
		if (posts.some((p) => p.preparing)) {
			phase = { kind: 'failed', error: 'Wait a moment for the pictures to be ready.' };
			return;
		}
		checking = false;
		phase = { kind: 'sending' };

		const drafts: PostDraft[] = [];
		for (const post of posts) {
			const t = post.target;
			const wanted = t && !(t.kind === 'card' && post.pictures.length) ? t : null;
			const got = wanted && (await loadTarget(wanted));
			const draft = shallow(post);
			draft.unloaded = !!wanted && !got;
			if (got?.kind === 'card') draft.card = got.card;
			if (got?.kind === 'record' && !draft.record) draft.record = strong(got.record);
			drafts.push(draft);
		}
		const reply = context ? { root: context.root, parent: strong(context.parent) } : null;
		try {
			const { posted, asWritten } = await sendOnce(
				session,
				repo,
				{ posts: drafts, reply, dids, langs: [lang] },
				held,
				(rkeys) => {
					held = rkeys;
					return keepDraft(repo, at, snapshot());
				}
			);
			held = [];
			if (asWritten) await dropDraft(repo, at);
			else await keepDraft(repo, at, snapshot());
			sent(
				intent,
				posted,
				asWritten
					? undefined
					: 'An earlier try went through after all, as you had it then. What you have changed since is kept as a draft.'
			);
		} catch (e) {
			failed(e, 'The post did not go through.');
		}
	}

	function sent(intent: Intent, posted: Posted[], note?: string) {
		const { createdAt } = posted[0].record;
		phase = { kind: 'done', posted, createdAt, edited: false, reply: !!context, note };
		composer.tell({ kind: 'posted', intent, posts: posted });
	}

	async function saveEdit(open: Editing) {
		const session = account.session;
		const repo = account.did;
		const at = slot;
		const next = editResult;
		if (!session || !repo || !at || !next) return;
		if ('error' in next) {
			phase = { kind: 'failed', error: next.error };
			return;
		}
		phase = { kind: 'sending' };
		try {
			const out = await editPost(session, repo, { uri: open.uri, cid: open.cid }, next);
			await dropDraft(repo, at);
			const post = { uri: out.uri, cid: out.cid, url: postUrl(out.uri), record: next };
			phase = {
				kind: 'done',
				posted: [post],
				createdAt: open.record.createdAt,
				edited: true,
				reply: !!open.record.reply
			};
			composer.tell({ kind: 'edited', post });
		} catch (e) {
			failed(e, 'The edit did not go through.');
		}
	}

	function failed(e: unknown, fallback: string) {
		if (e instanceof NeedsPermission) account.cannotPost();
		phase = afterFailure(e, fallback);
	}

	async function allow() {
		await flush();
		composer.comeBackTo();
		void account.allowPosting();
	}

	async function discard() {
		const session = account.session;
		if (held.length && session && owner && slot) {
			// It may be on the account already, and then the words can't be let go of as if it weren't.
			checking = true;
			phase = { kind: 'sending' };
			try {
				const posted = await landed(session, owner, held);
				if (posted.length) {
					await dropDraft(owner, slot);
					held = [];
					sent(
						composer.intent,
						posted,
						'An earlier try went through after all. You can delete it here.'
					);
					return;
				}
			} catch (e) {
				return failed(e, 'The draft could not be discarded.');
			}
		}
		if (owner && slot) await dropDraft(owner, slot);
		if (isOver(phase)) {
			// Nothing is open now, so it is all read again.
			owner = null;
			return begin(composer.intent, account.did);
		}
		for (const post of posts) post.release();
		editors = [];
		phase = { kind: 'writing' };
		fill(composer.intent, null, {
			context: context ?? undefined,
			quoted: quoted ?? undefined,
			editing: editing ?? undefined,
			thumbs: posts[0]?.pictures.map((p) => p.url)
		});
		void editors[0]?.focus();
	}

	/* ── After posting ── */

	let confirming = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	$effect(() => {
		if (phase.kind !== 'done') {
			confirming = false;
			deleteError = null;
		}
	});

	async function remove(posted: Posted[]) {
		const session = account.session;
		const repo = account.did;
		if (!session || !repo || deleting) return;
		deleting = true;
		deleteError = null;
		try {
			await deletePosts(
				session,
				repo,
				posted.map((p) => p.uri)
			);
			phase = { kind: 'deleted', count: posted.length };
			composer.tell({ kind: 'deleted', uris: posted.map((p) => p.uri) });
		} catch (e) {
			if (e instanceof NeedsPermission) account.cannotPost();
			deleteError = e instanceof Error ? e.message : 'The post could not be deleted. Try again.';
		} finally {
			deleting = false;
		}
	}

	const TITLES: Record<Intent['kind'], string> = {
		new: 'Post to Bluesky',
		reply: 'Reply on Bluesky',
		quote: 'Quote on Bluesky',
		edit: 'Edit your post'
	};

	const placeholder = (index: number) =>
		index > 0
			? 'Keep going'
			: composer.intent.kind === 'reply'
				? 'Write your reply'
				: composer.intent.kind === 'quote'
					? 'Say something about it'
					: 'Say something on Bluesky';

	const sendLabel = $derived(
		editing
			? 'Save edit'
			: posts.length > 1
				? `Post all ${posts.length}`
				: context
					? 'Reply'
					: 'Post'
	);
</script>

{#snippet out()}
	<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.4"
		/>
	</svg>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="composer drop"
	aria-labelledby="{uid}-title"
	bind:this={dialog}
	onclose={() => composer.hide()}
	oncancel={(event) => {
		if (sending || deleting) event.preventDefault();
	}}
	onpointerdown={(event) => (downOnVeil = event.target === event.currentTarget)}
	onclick={(event) => {
		// A press that began and ended on the veil round the sheet.
		if (downOnVeil && event.target === event.currentTarget && !sending && !deleting) {
			composer.hide();
		}
	}}
>
	<div class="body" {@attach fades}>
		<div class="head">
			{#if account.did}
				<Avatar did={account.did} name={account.name} src={me?.avatar} size={36} />
			{/if}
			<div class="head-text">
				<h2 id="{uid}-title" class="display">{TITLES[composer.intent.kind]}</h2>
				{#if account.handle}
					<span class="as mono"><span class="sr-only">as </span>@{account.handle}</span>
				{:else if account.did}
					<span class="as"><span class="sr-only">as </span>{account.name}</span>
				{/if}
			</div>
			<button
				class="btn x"
				data-kind="quiet"
				data-size="small"
				type="button"
				disabled={sending || deleting}
				onclick={() => composer.hide()}
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
				<span class="sr-only">Close</span>
			</button>
		</div>

		{#if phase.kind === 'loading'}
			<div class="waiting" aria-live="polite">
				<span class="bone"></span>
				<span class="bone" style:--bone-w="60%"></span>
				<span class="sr-only">Finding the post…</span>
			</div>
		{:else if phase.kind === 'blocked'}
			<div class="done" role="status">
				<p>{phase.error}</p>
				<div class="row">
					<button class="btn" type="button" onclick={() => composer.hide()}>Close</button>
				</div>
			</div>
		{:else if phase.kind === 'done'}
			{const done = $derived(phase)}
			{const single = $derived(done.posted.length === 1)}
			<div class="done" role="status">
				<p class="done-title">
					{done.edited
						? 'Your edit is saved.'
						: !single
							? 'Your thread is on Bluesky.'
							: done.reply
								? 'Your reply is on Bluesky.'
								: 'It’s on Bluesky.'}
				</p>
				<p class="muted">
					{done.note
						? done.note
						: done.edited
							? 'Bluesky shows the new version once it has taken it in, usually within a few seconds.'
							: single
								? 'Your post is in your own account, at your host, like any other.'
								: 'Your posts are in your own account, at your host, like any others.'}
				</p>
				{#if confirming}
					<div class="confirm">
						<p class="small">
							{single
								? 'Delete this post from Bluesky? This can’t be undone.'
								: `Delete all ${done.posted.length} posts of this thread from Bluesky? This can’t be undone.`}
						</p>
						{#if deleteError}<p class="problem small" role="alert">{deleteError}</p>{/if}
						<div class="row">
							<button
								class="btn danger"
								type="button"
								disabled={deleting}
								onclick={() => remove(done.posted)}
							>
								{deleting ? 'Deleting…' : single ? 'Delete it' : 'Delete them'}
							</button>
							<button
								class="btn"
								data-kind="quiet"
								type="button"
								disabled={deleting}
								onclick={() => (confirming = false)}
							>
								Keep {single ? 'it' : 'them'}
							</button>
						</div>
					</div>
				{:else}
					<div class="row">
						<a
							class="btn"
							data-kind="primary"
							href={done.posted[0].url}
							target="_blank"
							rel="noopener"
						>
							See it {@render out()}
						</a>
						{#if single && !done.edited && canStillEdit(done.createdAt, now)}
							<button class="btn" type="button" onclick={() => composer.edit(done.posted[0].uri)}>
								Edit
								<span class="mono small muted">
									{clock(Date.parse(done.createdAt) + EDIT_OFFER_MS - now)}
								</span>
							</button>
						{/if}
						<button class="btn" type="button" onclick={() => (confirming = true)}>Delete</button>
						<button class="btn" data-kind="quiet" type="button" onclick={() => composer.show()}>
							Write another
						</button>
					</div>
				{/if}
			</div>
		{:else if phase.kind === 'deleted'}
			<div class="done" role="status">
				<p class="done-title">Deleted.</p>
				<p class="muted">
					{phase.count === 1 ? 'It’s' : 'They’re'} gone from your account. Bluesky may take a moment to
					stop showing {phase.count === 1 ? 'it' : 'them'}.
				</p>
				<div class="row">
					<button class="btn" type="button" onclick={() => composer.show()}>Write another</button>
				</div>
			</div>
		{:else if writing}
			{#if context}
				<div class="replying">
					<span class="small muted">Replying to</span>
					<Embedded record={context.parent} />
					{#if gateShut}
						<p class="problem small">
							Replies are turned off in this thread, so Bluesky wouldn’t show yours.
						</p>
					{:else if gate}
						<p class="note small">
							Only some people can reply in this thread: {gateWords}. If you aren’t one of them,
							Bluesky won’t show your reply.
						</p>
					{/if}
				</div>
			{/if}

			{#if editing}
				<p class="note small">
					You can change the words and the pictures’ descriptions. Mentions, links and tags have to
					stay as they are, and so does anything under the post.
					{#if editLeft > 0}
						<span class="mono">{clock(editLeft)}</span> left.
					{/if}
				</p>
			{/if}

			<div class="thread">
				{#each posts as post, i (post.id)}
					<PostEditor
						bind:this={editors[i]}
						{post}
						index={i}
						count={posts.length}
						{dids}
						{lang}
						editing={!!editing}
						disabled={sending}
						placeholder={placeholder(i)}
						onsend={send}
						onremove={posts.length > 1 ? () => removePost(i) : undefined}
					/>
				{/each}
			</div>

			{#if editError}
				<p class="problem small" role="alert">{editError}</p>
			{:else if editing && editLeft <= 0}
				<p class="problem small" role="alert">
					The time to edit this post has run out. Bluesky shows an edit only within five minutes of
					a post going up.
				</p>
			{/if}

			{#if account.posting === 'no'}
				<div class="allow">
					<p class="small">
						Your sign-in doesn’t include Bluesky posting yet. To allow it, you go to
						{account.server ?? 'your host'} once and come straight back, with this still here.
					</p>
				</div>
			{/if}

			{#if phase.kind === 'failed'}
				<p class="problem small" role="alert">{phase.error}</p>
			{/if}

			<div class="foot">
				{#if !editing}
					<div class="side">
						<button
							class="btn add"
							data-size="small"
							type="button"
							disabled={sending || posts.length >= MAX_THREAD}
							title={posts.length >= MAX_THREAD
								? `A thread can have ${MAX_THREAD} posts`
								: 'Add another post, to make a thread'}
							onclick={addPost}
						>
							<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.6" />
							</svg>
							<span><span class="sr-only">Add to </span>Thread</span>
						</button>

						{#if languages.length > 1}
							<label class="sr-only" for="{uid}-lang">Written in</label>
							<select id="{uid}-lang" class="field lang" bind:value={lang} disabled={sending}>
								{#each languages as code (code)}
									<option value={code}>{languageName(code)}</option>
								{/each}
							</select>
						{/if}
					</div>
				{/if}

				<div class="side end">
					{#if !sending && (editing ? editChanged : hasWords)}
						<button class="btn" data-kind="quiet" data-size="small" type="button" onclick={discard}>
							{editing ? 'Undo changes' : 'Discard'}
						</button>
					{/if}

					{#if account.posting === 'no'}
						<button
							class="btn"
							data-kind="primary"
							type="button"
							disabled={account.busy}
							onclick={allow}
						>
							{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
							{@render out()}
						</button>
					{:else}
						<BusyButton
							label={sendLabel}
							doing={editing ? 'Saving' : checking ? 'Checking' : 'Posting'}
							busy={sending}
							data-kind="primary"
							type="button"
							disabled={!canSend}
							onclick={send}
						/>
					{/if}
				</div>
			</div>
		{/if}
	</div>
</dialog>

<style>
	.composer {
		width: min(600px, calc(100vw - 32px));
		max-width: none;
		max-height: calc(100dvh - var(--bar-h) - 48px);
		margin: calc(var(--bar-h) + 24px) auto auto;
		padding: 0;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.composer::backdrop {
		background: var(--veil);
	}

	/* The box keeps its edge and shadow, and what is in it scrolls inside them. */
	.composer[open] {
		display: flex;
		flex-direction: column;
	}

	.body {
		display: grid;
		gap: 12px;
		padding: 16px 18px 18px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* The heading: whose account it is, what is being written, and the way out. */
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.head-text {
		flex: 1;
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	h2 {
		font-size: 1.2rem;
		line-height: 1.15;
	}

	.as {
		overflow: hidden;
		font-size: 0.86rem;
		line-height: 1.2;
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.as.mono {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.x {
		flex: none;
		align-self: start;
		width: 40px;
		margin: -4px -8px 0 0;
		padding: 0;
		color: var(--text-secondary);
	}

	.waiting {
		display: grid;
		gap: 10px;
		padding: 6px 0 12px;
	}

	.replying {
		display: grid;
		gap: 6px;
	}

	/* A thread: each post's box under the one before. */
	.thread {
		display: grid;
		gap: 14px;
	}

	.note {
		color: var(--text-secondary);
	}

	.allow {
		padding: 12px 14px;
		background: var(--accent-soft);
		border: var(--edge) solid var(--accent-soft-border);
		border-radius: var(--radius-card);
	}

	.problem {
		color: var(--danger);
	}

	/*
	 * One row: what adds to the post on the left, what ends it on the right.
	 * Where both don't fit, the right side goes under, still at the right.
	 */
	.foot,
	.side {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.side.end {
		justify-content: flex-end;
		margin-left: auto;
	}

	.add {
		gap: 6px;
		color: var(--text-secondary);
	}

	.lang {
		--caret-gap: 8px;
		width: auto;
		min-height: 32px;
		padding-block: 4px;
		padding-left: 10px;
		font-size: 0.86rem;
	}

	.done {
		display: grid;
		gap: 10px;
		padding: 8px 0 4px;
	}

	.done-title {
		font-size: 1.14rem;
		font-weight: 700;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 4px;
	}

	.row .mono {
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.confirm {
		display: grid;
		gap: 6px;
		padding: 12px 14px;
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
	}

	.danger {
		color: var(--danger);
		border-color: color-mix(in srgb, var(--danger) 55%, transparent);
	}

	/* A phone: a sheet from the top of the screen, clear of the keyboard. */
	@media (max-width: 760px) {
		.composer {
			position: fixed;
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--inset-top) - 2 * var(--dock-gap));
			margin: 0;
			border-radius: var(--radius-dock);
		}

		.body {
			gap: 10px;
			padding: 12px 14px 14px;
		}

		/* As tall as the button beside it, and in type iOS doesn't zoom the page for. */
		.lang {
			min-height: 40px;
			font-size: 16px;
		}
	}
</style>
