<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { SvelteMap } from 'svelte/reactivity';
	import { suggest, type Suggestion } from '#lib/atproto/typeahead.ts';
	import { hostOf } from '#lib/data/text.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import Embedded from './Embedded.svelte';
	import Pictures from './Pictures.svelte';
	import type { PostState } from './post-state.svelte.ts';
	import { isLoaded, loadTarget, type Loaded } from './previews.ts';
	import { resolveHandle } from './remote.ts';
	import { completeMention, MAX_GRAPHEMES, partialMention, runs } from './richtext.ts';

	/**
	 * One post's editor: a box with the words at its head, the pictures and
	 * the card or embedded record under them, and a strip of tools at its
	 * foot, so a post is one thing to look at and a thread is a row of them.
	 * What is written is marked as it will be in the post (mentions, links,
	 * tags) and counted as Bluesky counts it. Typing @ and a few letters
	 * lists accounts to mention. Pictures come from the button in the strip,
	 * or are pasted or dropped in. The first link gets a card, or embeds the
	 * post, feed, list or starter pack it points to. What the box has to say
	 * about any of that goes under it.
	 *
	 * In an edit only the words and the pictures' descriptions can change, so
	 * there is no picture button and nothing new is embedded.
	 */
	let {
		post,
		index = 0,
		count = 1,
		dids,
		lang,
		editing = false,
		disabled = false,
		placeholder = 'Say something on Bluesky',
		onsend,
		onremove
	}: {
		post: PostState;
		index?: number;
		count?: number;
		/** Handles looked up, in lower case: a DID, or null when nobody was found. Shared by the thread. */
		dids: SvelteMap<string, string | null>;
		lang: string;
		editing?: boolean;
		disabled?: boolean;
		placeholder?: string;
		onsend: () => void;
		onremove?: () => void;
	} = $props();

	const uid = $props.id();

	let field = $state<HTMLTextAreaElement>();
	let scroller = $state<HTMLElement>();
	let mark = $state<HTMLElement>();
	let picker = $state<HTMLInputElement>();

	let caret = $state(0);
	let focused = $state(false);
	let dragging = $state(false);
	let pictureNote = $state<string | null>(null);

	const pieces = $derived(runs(post.text, post.spans));
	const left = $derived(MAX_GRAPHEMES - post.prepared.graphemes);
	const ring = $derived(Math.min(1, post.prepared.graphemes / MAX_GRAPHEMES));
	const which = $derived(count > 1 ? `post ${index + 1} of ${count}` : 'post');

	/** Put the caret in the field, at the end. */
	export async function focus() {
		await tick();
		field?.focus();
		const end = post.text.length;
		field?.setSelectionRange(end, end);
		caret = end;
	}

	/* ── Mentions ── */

	// Look up each mention the caret has left, so one that belongs to nobody can be marked.
	const finished = $derived(
		post.spans
			.filter((s) => s.kind === 'mention' && !(focused && caret >= s.start && caret <= s.end))
			.map((s) => (s.kind === 'mention' ? s.handle.toLowerCase() : ''))
			.join(' ')
	);

	$effect(() => {
		const handles = finished.split(' ').filter(Boolean);
		const timer = setTimeout(() => {
			for (const handle of handles) {
				if (dids.get(handle)) continue;
				void resolveHandle(handle).then((did) => {
					if (did !== undefined) dids.set(handle, did);
				});
			}
		}, 400);
		return () => clearTimeout(timer);
	});

	const missing = $derived(
		post.spans.flatMap((s) =>
			s.kind === 'mention' && dids.get(s.handle.toLowerCase()) === null ? [s.handle] : []
		)
	);

	/* ── Accounts to mention, as a handle is typed ── */

	const partial = $derived(focused ? partialMention(post.text, caret) : null);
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
		const out = completeMention(post.text, partial, option.handle);
		dids.set(option.handle.toLowerCase(), option.did);
		post.text = out.text;
		options = [];
		await tick();
		field?.focus();
		field?.setSelectionRange(out.caret, out.caret);
		caret = out.caret;
	}

	function where() {
		caret = field?.selectionStart ?? post.text.length;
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
			onsend();
		}
	}

	/* ── Pictures ── */

	const canAdd = $derived(!editing && !disabled && post.room > 0);

	async function addPictures(files: readonly File[]) {
		const images = files.filter((file) => file.type.startsWith('image/'));
		if (!images.length) {
			if (files.length) pictureNote = 'Only pictures can go in a post here.';
			return;
		}
		pictureNote = null;
		pictureNote = await post.add(images);
	}

	function onpaste(event: ClipboardEvent) {
		if (editing) return;
		const files = [...(event.clipboardData?.files ?? [])].filter((f) =>
			f.type.startsWith('image/')
		);
		if (!files.length) return;
		event.preventDefault();
		void addPictures(files);
	}

	const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');

	function ondragover(event: DragEvent) {
		if (editing || disabled || !hasFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dragging = true;
	}

	function ondrop(event: DragEvent) {
		dragging = false;
		if (editing || disabled || !hasFiles(event)) return;
		event.preventDefault();
		void addPictures([...(event.dataTransfer?.files ?? [])]);
	}

	/* ── The card, or the embedded record ── */

	const targetKey = $derived(post.target ? `${post.target.kind} ${post.target.uri}` : null);
	let preview = $state<{ uri: string; status: 'loading' | 'ready' | 'none'; got: Loaded } | null>(
		null
	);

	$effect(() => {
		const key = targetKey;
		const t = untrack(() => post.target);
		if (editing || !key || !t) {
			preview = null;
			return;
		}
		preview = { uri: t.uri, status: 'loading', got: null };
		// Wait for a pause in the typing, so a link is not fetched a letter at a time.
		const timer = setTimeout(
			() => {
				void loadTarget(t).then((got) => {
					if (preview?.uri === t.uri) preview = { uri: t.uri, status: got ? 'ready' : 'none', got };
				});
			},
			isLoaded(t.uri) ? 0 : 700
		);
		return () => clearTimeout(timer);
	});

	/** A card is left out when the post has pictures: Bluesky shows one or the other. */
	const cardHidden = $derived(
		post.target?.kind === 'card' && (post.pictures.length > 0 || post.preparing > 0)
	);
	const firstLink = $derived(post.spans.some((span) => span.kind === 'link'));
	const embedding = $derived(
		!!preview && !cardHidden && (preview.status === 'loading' || !!preview.got)
	);
	/** Whether the box holds anything under the words. */
	const attached = $derived(
		post.pictures.length > 0 || post.preparing > 0 || !!post.quote || embedding
	);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="post"
	data-dragging={dragging || undefined}
	{ondragover}
	ondragleave={(event) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dragging = false;
	}}
	{ondrop}
>
	<div class="editor">
		<div class="scroller" bind:this={scroller} {@attach fades}>
			<div class="stack" data-short={index > 0 || attached || undefined}>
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
						{post.text.slice(0, partial.start)}<span bind:this={mark}>@</span>
					</div>
				{/if}
				<label class="sr-only" for="{uid}-text">
					{count > 1 ? `Post ${index + 1} of ${count}` : 'Your post'}
				</label>
				<textarea
					id="{uid}-text"
					class="input"
					bind:this={field}
					bind:value={post.text}
					rows="1"
					{placeholder}
					autocomplete="off"
					spellcheck="true"
					{lang}
					{disabled}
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
					{onkeydown}
					{onpaste}></textarea>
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

		{#if attached}
			<div class="attached">
				<Pictures {post} {editing} {disabled} />

				{#if post.quote}
					<Embedded
						record={post.quote}
						onremove={disabled ? undefined : () => (post.quote = null)}
						removeLabel="Stop quoting this post"
					/>
				{/if}

				{#if preview && embedding}
					{#if preview.got}
						{const linkUri = $derived(preview.uri)}
						<Embedded
							card={preview.got.kind === 'card' ? preview.got.card : null}
							record={preview.got.kind === 'record' ? preview.got.record : null}
							onremove={disabled ? undefined : () => post.dismissed.add(linkUri)}
							removeLabel={preview.got.kind === 'card' ? 'Take the card away' : 'Don’t embed this'}
						/>
					{:else}
						<div class="loading" aria-live="polite">
							<span class="small muted">
								{post.target?.kind === 'record'
									? 'Finding what the link points to…'
									: `Making a card for ${hostOf(preview.uri)}…`}
							</span>
						</div>
					{/if}
				{/if}
			</div>
		{/if}

		<!-- A press on the strip beside its buttons goes to the words, like one anywhere else in the box. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<div
			class="tools"
			onclick={(event) => {
				if (!(event.target as Element).closest('button')) field?.focus();
			}}
		>
			{#if !editing}
				<input
					class="sr-only"
					type="file"
					accept="image/*"
					multiple
					tabindex="-1"
					bind:this={picker}
					onchange={(event) => {
						const files = [...(event.currentTarget.files ?? [])];
						event.currentTarget.value = '';
						void addPictures(files);
					}}
				/>
				<button
					class="btn tool"
					data-kind="quiet"
					data-size="small"
					type="button"
					disabled={!canAdd}
					title={post.room > 0 ? 'Add pictures' : 'A post can have 4 pictures'}
					onclick={() => picker?.click()}
				>
					<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
						<rect
							x="2.5"
							y="3.5"
							width="15"
							height="13"
							rx="2"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
						/>
						<circle cx="7.2" cy="8" r="1.5" fill="currentColor" />
						<path
							d="m3 15 4.5-4.5 3 3 2.5-2.5 4 4"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
						/>
					</svg>
					<span class="sr-only">Add pictures{count > 1 ? ` to ${which}` : ''}</span>
				</button>
			{/if}

			<span class="spacer"></span>

			{#if onremove}
				<button
					class="btn out"
					data-kind="quiet"
					data-size="small"
					type="button"
					{disabled}
					onclick={onremove}
				>
					Take out<span class="sr-only"> {which}</span>
				</button>
			{/if}

			<span
				id="{uid}-count"
				class="count mono"
				data-over={post.prepared.over || undefined}
				data-near={(!post.prepared.over && left <= 20) || undefined}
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
				{#if post.prepared.over && post.prepared.graphemes <= MAX_GRAPHEMES}
					Too long to post
				{:else if post.prepared.over}
					{-left} over
				{:else}
					{post.prepared.graphemes}/{MAX_GRAPHEMES}
				{/if}
				<span class="sr-only">characters</span>
			</span>
		</div>
	</div>

	{#if missing.length}
		<p class="note small">
			{#if missing.length === 1}
				No account was found for @{missing[0]}, so it will be posted as plain text.
			{:else}
				No accounts were found for {missing.map((h) => `@${h}`).join(', ')}, so they will be posted
				as plain text.
			{/if}
		</p>
	{/if}

	{#if pictureNote}<p class="problem small" role="alert">{pictureNote}</p>{/if}

	{#if preview && !cardHidden}
		{#if preview.status === 'none'}
			<p class="note small">
				{post.target?.kind === 'record'
					? 'What the link points to could not be found, so it will be posted as a plain link.'
					: `No card could be made for ${hostOf(preview.uri)}. The link will be posted without one.`}
			</p>
		{/if}
	{:else if cardHidden}
		<p class="note small">
			A post with pictures doesn’t get a link card. The link stays in the text.
		</p>
	{:else if !editing && firstLink && !post.target && post.dismissed.size}
		<button class="link-btn small" type="button" {disabled} onclick={() => post.dismissed.clear()}>
			Show the card for the link again
		</button>
	{/if}
</div>

<style>
	.post {
		display: grid;
		gap: 8px;
	}

	/*
	 * The box: the words, then what goes under them in the post, then the
	 * tools. It has the edge and the focus ring that a field has, round all of
	 * it.
	 */
	.editor {
		position: relative;
		min-width: 0;
		background: var(--bg-primary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	@media (hover: hover) {
		.editor:hover {
			border-color: var(--border-strong);
		}
	}

	.editor:has(.input:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.post[data-dragging] .editor {
		outline: 2px dashed var(--text-accent);
		outline-offset: 2px;
	}

	.scroller {
		max-height: min(50dvh, 22em);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/*
	 * The field and the text behind it. The textarea is see-through, over a
	 * copy of its text set the same way, in which the mentions, links and
	 * tags are marked. The copy also gives the field its height, so it grows
	 * as it is written in.
	 */
	.stack {
		position: relative;
		display: grid;
		--lines: 4;
	}

	/* A later post of a thread, or one with something under its words, starts shorter. */
	.stack[data-short] {
		--lines: 2;
	}

	.mirror,
	.input {
		grid-area: 1 / 1;
		min-height: calc(1.5em * var(--lines) + 16px);
		margin: 0;
		padding: 12px 14px 4px;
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

	/* The pictures, and the card or the record embedded: under the words, as in the post. */
	.attached {
		display: grid;
		gap: 10px;
		padding: 8px 14px 4px;
	}

	.loading {
		padding: 14px;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		background: var(--surface-subtle);
	}

	.note {
		color: var(--text-secondary);
	}

	.problem {
		color: var(--danger);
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

	/*
	 * The strip at the foot of the box. The picture button sits so that its
	 * drawing starts where the words do, and the count ends where they end.
	 */
	.tools {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 42px;
		padding: 2px 6px 6px;
		cursor: text;
	}

	.tool,
	.out {
		color: var(--text-secondary);
	}

	.out {
		font-weight: 500;
	}

	.tool {
		flex: none;
		width: 34px;
		min-height: 34px;
		padding: 0;
	}

	.spacer {
		flex: 1;
	}

	.count {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin: 0 8px 0 6px;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		cursor: default;
	}

	.count svg {
		flex: none;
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

	@media (max-width: 760px) {
		.mirror,
		.input {
			font-size: 16px;
		}

		.stack {
			--lines: 3;
		}

		.stack[data-short] {
			--lines: 2;
		}

		.scroller {
			max-height: 36dvh;
		}

		.tools {
			min-height: 44px;
			padding: 0 4px 4px;
		}

		/* A finger's width, and the drawing still starts where the words do. */
		.tool {
			width: 40px;
			min-height: 40px;
		}

		.count {
			margin-right: 10px;
		}
	}
</style>
