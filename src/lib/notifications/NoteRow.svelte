<script lang="ts" module>
	/** A small mark for each kind of notification, drawn on a 16 by 16 grid in the text's colour. */
	const GLYPHS: Record<string, string> = {
		like: 'M8 13.5S2.5 10 2.5 6.2A2.7 2.7 0 0 1 8 5a2.7 2.7 0 0 1 5.5 1.2C13.5 10 8 13.5 8 13.5z',
		repost: 'M3 6.5V5h8.5L9.5 3M13 9.5V11H4.5l2 2',
		follow:
			'M6.5 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2 13.5c.5-2.5 2.3-3.5 4.5-3.5s4 1 4.5 3.5M12.5 5v4M10.5 7h4',
		reply: 'M3 3.5h10v7H7.5L4.5 13v-2.5H3z',
		mention:
			'M10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zm0 0v1a1.5 1.5 0 0 0 3 0V8a5.5 5.5 0 1 0-2.2 4.4',
		quote: 'M3 9.5h3.5V13H3zm0 0C3 6 4 4.5 6.5 3.5M9.5 9.5H13V13H9.5zm0 0c0-3.5 1-5 3.5-6',
		poll: 'M3 13V8m5 5V3m5 10V6',
		up: 'M8 13V3.5M4 7.5l4-4 4 4',
		question: 'M5.8 6a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.9-1.1 1.6V10.5M8 12.5v.5',
		beat: 'M5 2.5h6v3.5a3 3 0 0 1-6 0zM5 4H2.5c0 2 1 3 2.6 3.1M11 4h2.5c0 2-1 3-2.6 3.1M8 9v2.5M5.5 13.5h5',
		thread: 'M3 4h10M3 8h10M3 12h6',
		lab: 'M6 2.5v4L2.8 12a1 1 0 0 0 .9 1.5h8.6a1 1 0 0 0 .9-1.5L10 6.5v-4M5 2.5h6',
		announcement: 'M2.5 6.5v3h2l5 3v-9l-5 3zM12 5.5a3.5 3.5 0 0 1 0 5',
		post: 'M3.5 2.5h6l3 3v8h-9zM9.5 2.5v3h3M5.5 8.5h5M5.5 11h3',
		pack: 'M2.5 5.5h11v8h-11zM5.5 5.5v-2h5v2M2.5 8.5h11',
		verified: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM5.6 8.1l1.7 1.7 3.1-3.5',
		unverified: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM6 6l4 4M10 6l-4 4',
		contact:
			'M3 2.5h10v11H3zM8 8.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 12c.4-1.4 1.5-2.2 3-2.2s2.6.8 3 2.2',
		react:
			'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM5.5 9.3c.6.9 1.5 1.4 2.5 1.4s1.9-.5 2.5-1.4M6 6.5v.5M10 6.5v.5'
	};

	/** Which mark a kind wears. */
	const GLYPH_OF: Record<string, string> = {
		like: 'like',
		repost: 'repost',
		follow: 'follow',
		reply: 'reply',
		'also-reply': 'reply',
		'reply-to-you': 'reply',
		comment: 'reply',
		'also-comment': 'reply',
		'answer-reply': 'reply',
		'also-answer-reply': 'reply',
		mention: 'mention',
		summon: 'announcement',
		reaction: 'react',
		quote: 'quote',
		votes: 'poll',
		poll: 'poll',
		'poll-closed': 'poll',
		upvotes: 'up',
		experiment: 'lab',
		answer: 'question',
		'question-up': 'question',
		beat: 'beat',
		thread: 'thread',
		announcement: 'announcement',
		'like-via-repost': 'like',
		'repost-via-repost': 'repost',
		'subscribed-post': 'post',
		'starterpack-joined': 'pack',
		verified: 'verified',
		unverified: 'unverified',
		'contact-match': 'contact'
	};
</script>

<script lang="ts">
	import { faceFor } from '#lib/atproto/faces.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { ROOMS } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { tick } from 'svelte';
	import { folds } from './announcements.ts';
	import { whoLine, type Note } from './notes.ts';

	/**
	 * One notification: who did what, to what, and when. The whole row goes
	 * to where it happened. New ones (dated after the list was last looked
	 * at) are tinted and dotted. An announcement is drawn as a note pinned
	 * up, rather than as a line: whole, or if it is a long one its first
	 * lines, with a button for the rest (`folds` in ./announcements.ts). One
	 * from Bluesky says whether it is from the cluster: if so it wears the
	 * Feed's ink and a simcluster tag, and if not it is drawn quieter, with
	 * no ink.
	 */
	let {
		note,
		fresh = false,
		onpick,
		children
	}: {
		note: Note;
		fresh?: boolean;
		/** Called when the row is pressed: the panel closes itself. */
		onpick?: () => void;
		/** Anything more to put under it: the announcer's button to take it down. */
		children?: import('svelte').Snippet;
	} = $props();

	const href = $derived.by(() => {
		const to = note.href;
		if (!to) return undefined;
		return to.startsWith('https://bsky.app/') ? client.link(to) : to;
	});
	const external = $derived(!!href && /^https?:\/\//.test(href));
	/** From Bluesky, and from someone outside the cluster. */
	const elsewhere = $derived(note.source === 'bluesky' && !note.cluster);
	const room = $derived(ROOMS.find((r) => r.id === note.room));
	const where = $derived(
		note.source === 'bluesky'
			? 'Bluesky'
			: note.source === 'announcement'
				? 'Announcement'
				: room?.name
	);
	const names = $derived(
		whoLine(
			note.who.map((w) => w.name),
			note.count
		)
	);
	const faces = $derived(note.who.slice(0, 3));
	const glyph = $derived(GLYPHS[GLYPH_OF[note.kind] ?? ''] ?? null);
	const when = $derived(timeAgo(note.at, clock.now));
	const stamp = $derived(new Date(note.at).toLocaleString());

	/* ── A long announcement ── */

	const long = $derived(note.source === 'announcement' && folds(note.quote ?? ''));
	let open = $state(false);
	let card = $state<HTMLElement>();

	/** Folding one read to its foot would leave the window far below it, so its top is brought back. */
	async function fold() {
		open = !open;
		if (open) return;
		await tick();
		card?.scrollIntoView({ block: 'nearest' });
	}
</script>

{#if note.source === 'announcement'}
	<article class="announcement" data-fresh={fresh || undefined} bind:this={card}>
		<header class="a-head">
			<span class="a-mark" aria-hidden="true">
				<svg viewBox="0 0 16 16" width="16" height="16">
					<path d={GLYPHS.announcement} />
				</svg>
			</span>
			<span class="kicker mono">Announcement</span>
			<time class="when mono" datetime={new Date(note.at).toISOString()} title={stamp}>{when}</time>
			{#if fresh}<span class="dot" aria-hidden="true"></span><span class="sr-only">New</span>{/if}
		</header>
		<p class="a-text" data-folded={(long && !open) || undefined}>{note.quote}</p>
		{#if long}
			<button
				class="btn a-fold"
				data-size="small"
				data-kind="quiet"
				type="button"
				aria-expanded={open}
				onclick={fold}
			>
				{open ? 'Show less' : 'Show all'}
			</button>
		{/if}
		<footer class="a-foot">
			<span class="by small muted">From {names}</span>
			{#if href}
				<a
					class="btn"
					data-size="small"
					{href}
					target={external ? '_blank' : undefined}
					rel={external ? 'noopener' : undefined}
					onclick={onpick}
				>
					Read more
				</a>
			{/if}
		</footer>
		{@render children?.()}
	</article>
{:else}
	<svelte:element
		this={href ? 'a' : 'div'}
		class="note"
		data-fresh={fresh || undefined}
		data-elsewhere={elsewhere || undefined}
		style:--room={room?.color}
		{href}
		target={external ? '_blank' : undefined}
		rel={external ? 'noopener' : undefined}
		onclick={href ? onpick : undefined}
		role={href ? undefined : 'group'}
	>
		<span class="faces" data-many={faces.length > 1 || undefined} aria-hidden="true">
			{#if faces.length}
				{#each faces as who, i (who.id)}
					<span class="face" style:--i={i}>
						<Disc
							author={{ id: who.id, name: who.name }}
							picture={who.avatar ?? faceFor(who.id)?.avatar}
							size={faces.length > 1 ? 26 : 34}
						/>
					</span>
				{/each}
			{:else if glyph}
				<span class="system">
					<svg viewBox="0 0 16 16" width="18" height="18"><path d={glyph} /></svg>
				</span>
			{/if}
			{#if glyph && faces.length}
				<span class="glyph">
					<svg viewBox="0 0 16 16" width="11" height="11"><path d={glyph} /></svg>
				</span>
			{/if}
		</span>
		<span class="body">
			<span class="line">
				{#if fresh}<span class="sr-only">New: </span>{/if}
				{#if names}<strong>{names}</strong>{/if}
				{note.verb}{#if note.subject}{' '}<q>{note.subject}</q>{/if}
			</span>
			{#if note.quote}
				<span class="quote">{note.quote}</span>
			{/if}
			<span class="meta mono">
				{#if room}<i class="swatch" aria-hidden="true"></i>{/if}
				{where}
				{#if note.source === 'bluesky' && note.cluster}
					<span class="tag">simcluster</span>
				{/if}
				<span aria-hidden="true">·</span>
				<time datetime={new Date(note.at).toISOString()} title={stamp}>{when}</time>
			</span>
		</span>
		{#if fresh}<span class="dot" aria-hidden="true"></span>{/if}
	</svelte:element>
{/if}

<style>
	svg path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* ─── A line ─── */

	.note {
		position: relative;
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) auto;
		align-items: start;
		gap: 10px;
		padding: 10px 10px 10px 8px;
		color: var(--text-primary);
		text-decoration: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		transition: background var(--motion-quick) var(--ease-soft);
	}

	a.note:hover {
		background: var(--bg-secondary);
	}

	.note[data-fresh] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	a.note[data-fresh]:hover {
		background: color-mix(in srgb, var(--accent-soft) 70%, var(--bg-secondary));
	}

	.faces {
		position: relative;
		display: block;
		width: 44px;
		height: 36px;
	}

	.face {
		position: absolute;
		top: 0;
		left: 0;
	}

	/* Several people overlap, the latest in front. */
	.faces[data-many] .face {
		top: calc(var(--i) * 5px);
		left: calc(var(--i) * 9px);
		z-index: calc(3 - var(--i));
	}

	.faces[data-many] .face :global(.disc) {
		box-shadow: 0 0 0 2px var(--bg-elevated);
	}

	.system {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		color: var(--room, var(--text-secondary));
		background: color-mix(in srgb, var(--room, var(--text-secondary)) 14%, var(--bg-elevated));
		border-radius: 50%;
	}

	/* What happened, on the corner of whoever did it. */
	.glyph {
		position: absolute;
		right: 2px;
		bottom: -2px;
		z-index: 4;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: 1px solid var(--border-medium);
		border-radius: 50%;
	}

	.body {
		display: grid;
		gap: 3px;
		min-width: 0;
	}

	.line {
		font-size: 0.94rem;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}

	.line strong {
		font-weight: 700;
	}

	q {
		quotes: '“' '”';
		font-weight: 600;
	}

	.quote {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.88rem;
		line-height: 1.4;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.meta {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 5px;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.swatch {
		width: 8px;
		height: 8px;
		background: var(--room, var(--text-tertiary));
		border-radius: 2px;
	}

	/* Bluesky from the cluster says so. */
	.tag {
		padding: 1px 6px;
		font-weight: 600;
		line-height: 1.4;
		color: var(--accent-soft-fg);
		background: var(--bg-elevated);
		border: 1px solid var(--accent-soft-border);
		border-radius: 999px;
	}

	/*
	 * Bluesky from outside the cluster is there, but steps back: quieter
	 * words, and when it is new, the dot without the tint.
	 */
	.note[data-elsewhere][data-fresh] {
		background: none;
		border-color: transparent;
	}

	a.note[data-elsewhere][data-fresh]:hover {
		background: var(--bg-secondary);
	}

	.note[data-elsewhere] .line {
		color: var(--text-secondary);
	}

	.note[data-elsewhere] .line strong {
		font-weight: 600;
	}

	.note[data-elsewhere] .face {
		opacity: 0.8;
	}

	.dot {
		width: 8px;
		height: 8px;
		margin-top: 6px;
		background: var(--fill-primary);
		border-radius: 50%;
	}

	/* ─── An announcement ─── */

	.announcement {
		display: grid;
		gap: 8px;
		padding: 12px 14px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-left: 4px solid var(--fill-primary);
		border-radius: var(--radius-control);
		scroll-margin-block: calc(var(--bar-h) + var(--inset-top) + 16px) 16px;
	}

	.announcement[data-fresh] {
		background: var(--accent-soft);
	}

	.a-head {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.a-mark {
		display: grid;
		color: var(--fill-primary);
	}

	.kicker {
		font-size: calc(0.78rem * var(--mono-scale));
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.when {
		margin-left: auto;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.a-head .dot {
		margin-top: 0;
	}

	.a-text {
		font-size: 0.98rem;
		line-height: 1.45;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.a-text[data-folded] {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 5;
		line-clamp: 5;
	}

	/* Its words line up with the announcement's: the button's own padding stands outside them. */
	.a-fold {
		justify-self: start;
		margin-left: calc(-10px - var(--edge));
	}

	.a-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	@media (max-width: 760px) {
		.note {
			padding: 12px 10px 12px 8px;
		}

		.a-fold {
			margin-left: calc(-12px - var(--edge));
		}
	}
</style>
