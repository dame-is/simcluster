<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { suggest, type Suggestion } from '#lib/atproto/typeahead.ts';
	import { hostOf, timeAgo } from '#lib/data/text.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import { composer, dropDraft, keepDraft, readDraft } from './composer.svelte.ts';
	import { target as targetFor, type Target } from './embed.ts';
	import { browserLanguages, NeedsPermission, newKey, publish } from './post.ts';
	import { fetchCard, fetchQuote, resolveHandle, type Card, type Quoted } from './remote.ts';
	import {
		completeMention,
		detect,
		MAX_GRAPHEMES,
		partialMention,
		prepare,
		runs
	} from './richtext.ts';

	/**
	 * Writing a post for Bluesky, in a sheet over the page. What is written is
	 * marked as it would be in the post (mentions, links, tags), counted as
	 * Bluesky counts it, and the first link gets a card, or quotes the post it
	 * points to. Typing @ and a few letters lists accounts to mention.
	 *
	 * In a wide window it hangs under the bar; on a phone it hangs from the top
	 * of the screen, so the keyboard comes up under it.
	 */

	const uid = $props.id();

	let dialog = $state<HTMLDialogElement>();
	let field = $state<HTMLTextAreaElement>();
	let scroller = $state<HTMLElement>();
	let mark = $state<HTMLElement>();

	let text = $state('');
	let caret = $state(0);
	let focused = $state(false);

	/** Links whose card or quote the writer took away. */
	const dismissed = new SvelteSet<string>();
	/** Handles looked up, in lower case: a DID, or null when nobody was found. */
	const dids = new SvelteMap<string, string | null>();

	const spans = $derived(detect(text));
	const pieces = $derived(runs(text, spans));
	const post = $derived(prepare(text));
	const target = $derived(targetFor(spans, dismissed));
	const targetKey = $derived(target ? `${target.kind} ${target.uri}` : null);
	const firstLink = $derived(spans.find((span) => span.kind === 'link'));

	const left = $derived(MAX_GRAPHEMES - post.graphemes);
	const ring = $derived(Math.min(1, post.graphemes / MAX_GRAPHEMES));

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

	/* ── The draft ── */

	let draftOf: string | null = null;
	$effect(() => {
		const did = account.did;
		untrack(() => {
			if (did === draftOf) return;
			draftOf = did;
			text = did ? readDraft(did) : '';
			reset();
		});
	});

	$effect(() => {
		const now = text;
		untrack(() => {
			if (account.did && phase.kind !== 'done') keepDraft(account.did, now);
		});
	});

	/* ── Open and shut ── */

	$effect(() => {
		if (!dialog) return;
		if (composer.open && !dialog.open) {
			dialog.showModal();
			if (phase.kind === 'done') reset();
			void tick().then(() => {
				field?.focus();
				field?.setSelectionRange(text.length, text.length);
				caret = text.length;
			});
		} else if (!composer.open && dialog.open) {
			dialog.close();
		}
	});

	// Signing out puts it away.
	$effect(() => {
		if (account.status !== 'in') untrack(() => composer.hide());
	});

	let downOnVeil = false;

	/* ── Mentions ── */

	// Look up each mention the caret has left, so one that belongs to nobody can be marked.
	const finished = $derived(
		spans
			.filter((s) => s.kind === 'mention' && !(focused && caret >= s.start && caret <= s.end))
			.map((s) => (s.kind === 'mention' ? s.handle.toLowerCase() : ''))
			.join(' ')
	);

	$effect(() => {
		const handles = finished.split(' ').filter(Boolean);
		const timer = setTimeout(() => {
			for (const handle of handles) {
				if (dids.get(handle)) continue;
				void resolveHandle(handle).then((did) => dids.set(handle, did));
			}
		}, 400);
		return () => clearTimeout(timer);
	});

	const missing = $derived(
		spans.flatMap((s) =>
			s.kind === 'mention' && dids.get(s.handle.toLowerCase()) === null ? [s.handle] : []
		)
	);

	/* ── Accounts to mention, as a handle is typed ── */

	const partial = $derived(focused ? partialMention(text, caret) : null);
	let options = $state<Suggestion[]>([]);
	let optionsFor = $state('');
	let active = $state(0);
	/** Where the list was put away with Escape: it stays away until another mention is started. */
	let shutAt = $state(-1);
	let listAt = $state({ top: 0, left: 0 });

	const listing = $derived(
		!!partial &&
			partial.start !== shutAt &&
			partial.query.length >= 2 &&
			optionsFor === partial.query &&
			options.length > 0
	);

	$effect(() => {
		const q = partial?.query ?? '';
		if (q.length < 2) return;
		const ask = new AbortController();
		const timer = setTimeout(async () => {
			const got = await suggest(q, ask.signal);
			if (ask.signal.aborted) return;
			options = got;
			optionsFor = q;
			active = 0;
		}, 200);
		return () => {
			clearTimeout(timer);
			ask.abort();
		};
	});

	// The list hangs under the line the mention is on.
	$effect(() => {
		if (!listing || !mark || !scroller) return;
		const top = mark.offsetTop + mark.offsetHeight - scroller.scrollTop + 4;
		const width = scroller.clientWidth;
		listAt = { top, left: Math.max(0, Math.min(mark.offsetLeft - 8, width - 280)) };
	});

	async function choose(option: Suggestion) {
		if (!partial) return;
		const out = completeMention(text, partial, option.handle);
		dids.set(option.handle.toLowerCase(), option.did);
		text = out.text;
		options = [];
		await tick();
		field?.focus();
		field?.setSelectionRange(out.caret, out.caret);
		caret = out.caret;
	}

	function where() {
		caret = field?.selectionStart ?? text.length;
	}

	function onkeydown(event: KeyboardEvent) {
		if (listing && partial) {
			const n = options.length;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				active = event.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
				return;
			}
			if (event.key === 'Enter' || event.key === 'Tab') {
				event.preventDefault();
				void choose(options[active]);
				return;
			}
			if (event.key === 'Escape') {
				// Put the list away, not the composer.
				event.preventDefault();
				event.stopPropagation();
				shutAt = partial.start;
				return;
			}
		}
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			void send();
		}
	}

	/* ── The card, or the quoted post ── */

	type Loaded = { kind: 'card'; card: Card } | { kind: 'quote'; quote: Quoted } | null;
	const loads = new Map<string, Promise<Loaded>>();

	function load(t: Target): Promise<Loaded> {
		let loading = loads.get(t.uri);
		if (!loading) {
			loading =
				t.kind === 'quote'
					? fetchQuote(t.post).then((quote) => (quote ? { kind: 'quote' as const, quote } : null))
					: fetchCard(t.uri).then((card) => (card ? { kind: 'card' as const, card } : null));
			loads.set(t.uri, loading);
			// One that could not be made is asked again the next time the link comes up.
			void loading.then((got) => {
				if (!got) loads.delete(t.uri);
			});
		}
		return loading;
	}

	let preview = $state<{ uri: string; status: 'loading' | 'ready' | 'none'; got: Loaded } | null>(
		null
	);

	$effect(() => {
		const key = targetKey;
		const t = untrack(() => target);
		if (!key || !t) {
			preview = null;
			return;
		}
		const known = loads.has(t.uri);
		preview = { uri: t.uri, status: 'loading', got: null };
		// Wait for a pause in the typing, so a link is not fetched a letter at a time.
		const timer = setTimeout(
			() => {
				void load(t).then((got) => {
					if (preview?.uri === t.uri) {
						preview = { uri: t.uri, status: got ? 'ready' : 'none', got };
					}
				});
			},
			known ? 0 : 700
		);
		return () => clearTimeout(timer);
	});

	/* ── Posting ── */

	type Phase =
		| { kind: 'writing' }
		| { kind: 'posting' }
		| { kind: 'failed'; error: string }
		| { kind: 'done'; url: string };

	let phase = $state<Phase>({ kind: 'writing' });
	/** The last post tried, and the key it was tried under, so trying it again cannot post it twice. */
	let tried: { text: string; uri: string | null; rkey: string } | null = null;

	const canPost = $derived(
		!!post.text && !post.over && phase.kind !== 'posting' && account.posting !== 'no'
	);

	function reset() {
		phase = { kind: 'writing' };
		tried = null;
		dismissed.clear();
	}

	async function send() {
		const session = account.session;
		const repo = account.did;
		if (!canPost || !session || !repo) return;
		phase = { kind: 'posting' };
		const t = target;
		const got = t ? await load(t) : null;
		const uri = t?.uri ?? null;
		if (!tried || tried.text !== post.text || tried.uri !== uri) {
			tried = { text: post.text, uri, rkey: newKey() };
		}
		try {
			const out = await publish(session, repo, {
				raw: text,
				dids,
				card: got?.kind === 'card' ? got.card : null,
				quote: got?.kind === 'quote' ? got.quote : null,
				langs: [lang],
				rkey: tried.rkey
			});
			dropDraft(repo);
			text = '';
			tried = null;
			dismissed.clear();
			phase = { kind: 'done', url: out.url };
		} catch (e) {
			if (e instanceof NeedsPermission) {
				account.cannotPost();
				phase = { kind: 'writing' };
				return;
			}
			phase = {
				kind: 'failed',
				error: e instanceof Error ? e.message : 'The post did not go through.'
			};
		}
	}

	function allow() {
		if (account.did) keepDraft(account.did, text);
		composer.comeBackTo();
		void account.allowPosting();
	}

	function discard() {
		text = '';
		if (account.did) dropDraft(account.did);
		reset();
		field?.focus();
	}

	async function another() {
		reset();
		await tick();
		field?.focus();
	}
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

{#snippet cross(label: string)}
	<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
	<span class="sr-only">{label}</span>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="composer"
	aria-labelledby="{uid}-title"
	bind:this={dialog}
	onclose={() => composer.hide()}
	oncancel={(event) => {
		if (phase.kind === 'posting') event.preventDefault();
	}}
	onpointerdown={(event) => (downOnVeil = event.target === event.currentTarget)}
	onclick={(event) => {
		// A press that began and ended on the veil round the sheet.
		if (downOnVeil && event.target === event.currentTarget && phase.kind !== 'posting') {
			composer.hide();
		}
	}}
>
	<div class="body">
		<div class="head">
			<h2 id="{uid}-title" class="display">Post to Bluesky</h2>
			<button
				class="btn x"
				data-kind="quiet"
				data-size="small"
				type="button"
				disabled={phase.kind === 'posting'}
				onclick={() => composer.hide()}
			>
				{@render cross('Close')}
			</button>
		</div>

		{#if phase.kind === 'done'}
			<div class="done" role="status">
				<p class="done-title">It’s on Bluesky.</p>
				<p class="muted">Your post is in your own account, at your host, like any other.</p>
				<div class="row">
					<a class="btn" data-kind="primary" href={phase.url} target="_blank" rel="noopener">
						See it on Bluesky {@render out()}
					</a>
					<button class="btn" type="button" onclick={another}>Write another</button>
				</div>
			</div>
		{:else}
			<div class="as">
				{#if account.did}
					<Avatar did={account.did} name={account.name} src={me?.avatar} size={28} />
				{/if}
				<span class="as-text">
					<span class="as-name">{account.name}</span>
					{#if account.handle}<span class="mono muted">@{account.handle}</span>{/if}
				</span>
			</div>

			<div class="editor">
				<div class="scroller" bind:this={scroller}>
					<div class="stack">
						<div class="mirror" aria-hidden="true">
							{#each pieces as piece, i (i)}
								{#if piece.span}
									<mark
										data-kind={piece.span.kind === 'mention' &&
										dids.get(piece.span.handle.toLowerCase()) === null
											? 'missing'
											: piece.span.kind}
									>
										{piece.text}
									</mark>
								{:else}{piece.text}{/if}
							{/each}&#8203;
						</div>
						{#if listing && partial}
							<div class="mirror measure" aria-hidden="true">
								{text.slice(0, partial.start)}<span bind:this={mark}>@</span>
							</div>
						{/if}
						<label class="sr-only" for="{uid}-text">Your post</label>
						<textarea
							id="{uid}-text"
							class="input"
							bind:this={field}
							bind:value={text}
							rows="1"
							placeholder="Say something on Bluesky"
							autocomplete="off"
							spellcheck="true"
							{lang}
							disabled={phase.kind === 'posting'}
							aria-describedby="{uid}-count"
							aria-autocomplete="list"
							aria-controls="{uid}-list"
							aria-activedescendant={listing ? `${uid}-opt-${active}` : undefined}
							oninput={where}
							onkeyup={where}
							onpointerup={where}
							onfocus={() => {
								focused = true;
								where();
							}}
							onblur={() => (focused = false)}
							{onkeydown}></textarea>
					</div>
				</div>
				<ul
					id="{uid}-list"
					class="list"
					role="listbox"
					aria-label="Accounts to mention"
					hidden={!listing}
					style:top="{listAt.top}px"
					style:left="{listAt.left}px"
				>
					{#each options as option, i (option.did)}
						<!-- The field keeps focus: the list is worked from it, by arrow keys or a press. -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id="{uid}-opt-{i}"
							role="option"
							aria-selected={i === active}
							onmousedown={(event) => event.preventDefault()}
							onclick={() => choose(option)}
						>
							<Avatar
								did={option.did}
								name={option.name ?? option.handle}
								src={option.avatar}
								size={28}
							/>
							<span class="opt">
								<span class="opt-name">{option.name ?? option.handle}</span>
								<span class="opt-handle mono">@{option.handle}</span>
							</span>
						</li>
					{/each}
				</ul>
			</div>

			{#if missing.length}
				<p class="note small">
					{#if missing.length === 1}
						No account was found for @{missing[0]}, so it will be posted as plain text.
					{:else}
						No accounts were found for {missing.map((h) => `@${h}`).join(', ')}, so they will be
						posted as plain text.
					{/if}
				</p>
			{/if}

			{#if preview}
				{#if preview.status === 'loading'}
					<div class="embed loading" aria-live="polite">
						<span class="small muted">
							{target?.kind === 'quote'
								? 'Finding the post…'
								: `Making a card for ${hostOf(preview.uri)}…`}
						</span>
					</div>
				{:else if preview.got?.kind === 'card'}
					{const card = $derived(preview.got.card)}
					{const linkUri = $derived(preview.uri)}
					<div class="embed card-embed">
						{#if card.image}
							<img class="thumb" src={card.image} alt="" loading="lazy" />
						{/if}
						<div class="embed-text">
							<span class="mono muted host">{hostOf(card.uri)}</span>
							{#if card.title}<strong class="title">{card.title}</strong>{/if}
							{#if card.description}<span class="small desc">{card.description}</span>{/if}
						</div>
						<button
							class="btn x drop"
							data-size="small"
							type="button"
							onclick={() => dismissed.add(linkUri)}
						>
							{@render cross('Take the card away')}
						</button>
					</div>
				{:else if preview.got?.kind === 'quote'}
					{const quote = $derived(preview.got.quote)}
					{const linkUri = $derived(preview.uri)}
					<div class="embed quote">
						<div class="quote-by">
							<Avatar
								did={quote.author.did}
								name={quote.author.displayName ?? quote.author.handle}
								src={quote.author.avatar}
								size={20}
							/>
							<strong>{quote.author.displayName ?? quote.author.handle}</strong>
							<span class="mono muted">@{quote.author.handle}</span>
							{#if quote.at}
								<span class="mono muted">· {timeAgo(Date.parse(quote.at), Date.now())}</span>
							{/if}
						</div>
						{#if quote.text}<p class="quote-text small">{quote.text}</p>{/if}
						<button
							class="btn x drop"
							data-size="small"
							type="button"
							onclick={() => dismissed.add(linkUri)}
						>
							{@render cross('Stop quoting this post')}
						</button>
					</div>
				{:else}
					<p class="note small">
						{target?.kind === 'quote'
							? 'That post could not be found, so it will be posted as a link.'
							: `No card could be made for ${hostOf(preview.uri)}. The link will be posted without one.`}
					</p>
				{/if}
			{:else if firstLink && !target && dismissed.size}
				<button class="link-btn small" type="button" onclick={() => dismissed.clear()}>
					Add a card for the link again
				</button>
			{/if}

			{#if account.posting === 'no'}
				<div class="allow">
					<p class="small">
						Your sign-in doesn’t include posting yet. To allow it, you go to
						{account.server ?? 'your host'} once and come straight back, with this post still here.
					</p>
				</div>
			{/if}

			{#if phase.kind === 'failed'}
				<p class="problem small" role="alert">{phase.error}</p>
			{/if}

			<div class="foot">
				<span
					id="{uid}-count"
					class="count mono"
					data-over={post.over || undefined}
					data-near={(!post.over && left <= 20) || undefined}
					title="Counted as Bluesky counts it: a link counts as its short form"
				>
					<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
						<circle class="track" cx="10" cy="10" r="8" />
						<circle
							class="fill"
							cx="10"
							cy="10"
							r="8"
							pathLength="100"
							stroke-dasharray="{ring * 100} 100"
						/>
					</svg>
					{#if post.over && post.graphemes <= MAX_GRAPHEMES}
						Too long to post
					{:else if post.over}
						{-left} over
					{:else}
						{post.graphemes}/{MAX_GRAPHEMES}
					{/if}
					<span class="sr-only">characters</span>
				</span>

				{#if languages.length > 1}
					<label class="sr-only" for="{uid}-lang">Written in</label>
					<select id="{uid}-lang" class="field lang" bind:value={lang}>
						{#each languages as code (code)}
							<option value={code}>{languageName(code)}</option>
						{/each}
					</select>
				{/if}

				<span class="spacer"></span>

				{#if text.trim() && phase.kind !== 'posting'}
					<button class="btn" data-kind="quiet" data-size="small" type="button" onclick={discard}>
						Discard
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
					<button class="btn" data-kind="primary" type="button" disabled={!canPost} onclick={send}>
						{phase.kind === 'posting' ? 'Posting…' : 'Post'}
					</button>
				{/if}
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
		overflow-y: auto;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.composer::backdrop {
		background: var(--veil);
	}

	.body {
		display: grid;
		gap: 14px;
		padding: 18px;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	h2 {
		font-size: 1.3rem;
	}

	.x {
		width: 40px;
		margin: -6px -8px -6px 0;
		padding: 0;
		color: var(--text-secondary);
	}

	.as {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.as-text {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		min-width: 0;
	}

	.as-name {
		font-weight: 600;
	}

	.as-text .mono {
		font-size: calc(0.86rem * var(--mono-scale));
	}

	/*
	 * The field and the text behind it. The textarea is see-through, over a
	 * copy of its text set the same way, in which the mentions, links and
	 * tags are marked. The copy also gives the field its height, so it grows
	 * as it is written in.
	 */
	.editor {
		position: relative;
		background: var(--bg-primary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.editor:hover {
		border-color: var(--border-strong);
	}

	.editor:has(.input:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.scroller {
		max-height: min(50dvh, 22em);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.stack {
		position: relative;
		display: grid;
	}

	.mirror,
	.input {
		grid-area: 1 / 1;
		min-height: calc(1.5em * 5 + 24px);
		margin: 0;
		padding: 12px 14px;
		font-size: 1.06rem;
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: break-word;
		word-break: normal;
		tab-size: 4;
	}

	.mirror {
		color: transparent;
		pointer-events: none;
	}

	.measure {
		position: absolute;
		inset: 0;
		visibility: hidden;
	}

	.input {
		display: block;
		width: 100%;
		height: 100%;
		color: var(--text-primary);
		background: transparent;
		border: 0;
		outline: none;
		resize: none;
		overflow: hidden;
	}

	.input::placeholder {
		color: var(--text-faint);
	}

	mark {
		color: transparent;
		background: none;
		border-radius: 2px;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}

	mark[data-kind='mention'] {
		background: color-mix(in srgb, var(--text-accent) 16%, transparent);
	}

	mark[data-kind='link'],
	mark[data-kind='tag'] {
		text-decoration: underline 1.5px var(--text-accent);
		text-underline-offset: 3px;
	}

	mark[data-kind='tag'] {
		background: color-mix(in srgb, var(--text-accent) 8%, transparent);
	}

	mark[data-kind='missing'] {
		text-decoration: underline wavy 1px var(--danger);
		text-underline-offset: 3px;
	}

	/* Accounts to mention, under the line being written. */
	.list {
		position: absolute;
		z-index: 5;
		width: min(300px, 100%);
		display: grid;
		padding: 4px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.list[hidden] {
		display: none;
	}

	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 8px;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.list li:hover,
	.list li[aria-selected='true'] {
		background: var(--bg-tertiary);
	}

	.opt {
		display: grid;
		min-width: 0;
	}

	.opt-name,
	.opt-handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.opt-name {
		font-weight: 600;
	}

	.opt-handle {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	/* ── What goes under the text ── */

	.embed {
		position: relative;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		background: var(--surface-subtle);
	}

	.loading {
		padding: 14px;
	}

	.card-embed {
		display: grid;
		overflow: hidden;
	}

	.thumb {
		display: block;
		width: 100%;
		aspect-ratio: 1.91;
		max-height: 200px;
		object-fit: cover;
		background: var(--bg-tertiary);
		border-bottom: 1px solid var(--border-medium);
	}

	.embed-text {
		display: grid;
		gap: 2px;
		padding: 10px 14px 12px;
		min-width: 0;
	}

	.host {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.title {
		font-weight: 600;
		line-height: 1.3;
	}

	.desc,
	.quote-text {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		color: var(--text-secondary);
	}

	.desc {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.quote {
		display: grid;
		gap: 6px;
		padding: 12px 48px 12px 14px;
	}

	.quote-by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		min-width: 0;
	}

	.quote-by .mono {
		font-size: calc(0.82rem * var(--mono-scale));
	}

	.quote-text {
		-webkit-line-clamp: 4;
		line-clamp: 4;
		white-space: pre-wrap;
	}

	.drop {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 32px;
		margin: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
	}

	.note {
		color: var(--text-secondary);
	}

	.link-btn {
		justify-self: start;
		padding: 0;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
	}

	.link-btn:hover {
		text-decoration: underline;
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

	/* ── The foot: the count, the language, and posting ── */

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.spacer {
		flex: 1;
	}

	.count {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	.count svg {
		rotate: -90deg;
	}

	.track,
	.fill {
		fill: none;
		stroke-width: 2.5;
	}

	.track {
		stroke: var(--border-medium);
	}

	.fill {
		stroke: var(--text-secondary);
		transition: stroke-dasharray var(--motion-quick) var(--ease-soft);
	}

	.count[data-near] {
		color: var(--text-primary);
	}

	.count[data-near] .fill {
		stroke: var(--text-primary);
	}

	.count[data-over] {
		font-weight: 600;
		color: var(--danger);
	}

	.count[data-over] .fill {
		stroke: var(--danger);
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
			gap: 12px;
			padding: 14px 16px 16px;
		}

		.mirror,
		.input {
			min-height: calc(1.5em * 4 + 24px);
			font-size: 16px;
		}

		.scroller {
			max-height: 36dvh;
		}

		.foot .btn[data-kind='primary'] {
			min-width: 96px;
		}
	}
</style>
