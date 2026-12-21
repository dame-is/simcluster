<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { snippet, whoLine, type Note } from '#lib/notifications/notes.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import { AWAY_CHOICES, awayFor, headline, summaryOf, whenWas } from './away.ts';
	import { away } from './away.svelte.ts';

	/**
	 * What happened while the member was away (./away.ts), opened from the
	 * card that offers it (./AwayNote.svelte) or from the overview: how long
	 * they were gone, what the notifications have for them, each room that
	 * had something added with a line on it and a few things picked out, and
	 * who took part. Everything in it goes to where it is, and going there
	 * puts the summary away.
	 *
	 * It is the whole of it at a glance, so a notification is one line here,
	 * as a thing picked out of a room is, and the Notifications page has it
	 * in full.
	 *
	 * It counts on to now while it is open, so something added as it is read
	 * is in it too. At its foot is when the card comes up by itself, the same
	 * choice as on the Settings page.
	 *
	 * Drawn by the layout, for whoever is signed in. It drops in as the other
	 * dialogs do (`dialog.drop` in src/motion.css).
	 */

	/** How many of the notifications for the member are shown before the way to all of them. */
	const FOR_YOU = 4;
	/** How many faces before "and N more". */
	const FACES = 14;

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();

	const me = $derived(store.me);
	/**
	 * The time away and what happened in it, worked out only while it is
	 * open, and kept for the moment it takes to close.
	 */
	const live = $derived.by(() => {
		const back = away.open ? away.at(clock.now) : null;
		return back && me
			? { back, summary: summaryOf(store.db, me.id, back.since, clock.now, notifications.notes) }
			: null;
	});
	const view = kept(() => live);
	const back = $derived(view.current?.back ?? null);
	const summary = $derived(view.current?.summary ?? null);

	// Open when asked, from wherever.
	$effect(() => {
		const open = away.open && !!away.at(clock.now);
		untrack(() => {
			if (open && !dialog?.open) dialog?.showModal();
			if (!open && dialog?.open) dialog.close();
		});
	});

	const close = () => dialog?.close();

	/** A notification in a line: who did what to what, or an announcement's first words. */
	function said(note: Note): string {
		if (note.source === 'announcement') return snippet(note.quote ?? '', 110);
		const who = whoLine(
			note.who.map((w) => w.name),
			note.count
		);
		return `${[who, note.verb].filter(Boolean).join(' ')}${note.subject ? ` “${note.subject}”` : ''}`;
	}

	/** Where it was, and when. */
	function where(note: Note): string {
		const when = timeAgo(note.at, clock.now);
		if (note.source === 'announcement') {
			const from = whoLine(note.who.map((w) => w.name));
			return `Announcement${from ? ` from ${from}` : ''} · ${when}`;
		}
		const room = roomById(note.room ?? '');
		return room ? `${room.name} · ${when}` : when;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="away drop"
	bind:this={dialog}
	aria-labelledby="{uid}-title"
	onclose={() => (away.open = false)}
	onclick={(event) => {
		// A press on the backdrop puts it away, and so does following anything in it.
		const target = event.target as Element;
		if (target === dialog || target.closest('a[href]')) close();
	}}
>
	{#if back}
		<div class="body">
			<header class="head">
				<p class="kicker mono">Welcome back</p>
				<h2 id="{uid}-title" class="display">While you were away</h2>
				<p class="lede">
					You were last here {whenWas(back.since, clock.now)}, {awayFor(back.since, back.at)} ago.
					{#if summary && store.settled}{headline(summary)}{/if}
				</p>
			</header>

			{#if !store.settled}
				<p class="small muted">Still reading the rooms. What happened will be here in a moment.</p>
			{:else if summary}
				{#if summary.forYou.length}
					<section aria-labelledby="{uid}-you">
						<h3 id="{uid}-you" class="kicker mono">For you</h3>
						<ul class="picks for-you">
							{#each summary.forYou.slice(0, FOR_YOU) as note (note.id)}
								{const room = $derived(roomById(note.room ?? ''))}
								{const outside = $derived(!!note.href && /^https?:\/\//.test(note.href))}
								<li style:--room={room?.color ?? 'var(--text-tertiary)'}>
									{#if note.href}
										<a
											href={note.href}
											target={outside ? '_blank' : undefined}
											rel={outside ? 'noopener noreferrer' : undefined}
										>
											{said(note)}
										</a>
									{:else}
										<span>{said(note)}</span>
									{/if}
									<span class="note small muted"><span class="swatch"></span>{where(note)}</span>
								</li>
							{/each}
						</ul>
						<a class="more small" href={resolve('/notifications')}>
							{summary.forYou.length > FOR_YOU
								? `${summary.forYou.length - FOR_YOU} more in your notifications`
								: 'All your notifications'}
						</a>
					</section>
				{/if}

				<section aria-labelledby="{uid}-rooms">
					<h3 id="{uid}-rooms" class="kicker mono">In the rooms</h3>
					{#if summary.rooms.length}
						<ul class="rooms">
							{#each summary.rooms as part (part.room)}
								{const room = $derived(roomById(part.room))}
								{#if room}
									<li class="room" style:--room={room.color}>
										<a class="name" href={resolve(room.path)}>{room.name}</a>
										{#if part.line}<p class="line small">{part.line}</p>{/if}
										{#if part.picks.length}
											<ul class="picks">
												{#each part.picks as pick (pick.href + pick.text)}
													<li>
														<a href={pick.href}>{pick.text}</a>
														{#if pick.note}<span class="note small muted">{pick.note}</span>{/if}
													</li>
												{/each}
											</ul>
										{/if}
									</li>
								{/if}
							{/each}
						</ul>
					{:else}
						<p class="small muted">Nobody added anything to the rooms while you were away.</p>
					{/if}
				</section>

				{#if summary.people.length}
					<section aria-labelledby="{uid}-who">
						<h3 id="{uid}-who" class="kicker mono">Who took part</h3>
						<div class="faces">
							{#each summary.people.slice(0, FACES) as by (by.id)}
								<span class="face" title={by.name}><Disc author={by} size={32} /></span>
							{/each}
							{#if summary.people.length > FACES}
								<span class="more-faces small mono">+{summary.people.length - FACES}</span>
							{/if}
						</div>
					</section>
				{/if}
			{/if}

			<footer class="foot">
				<div class="choice">
					<p class="small muted" id="{uid}-choice">Offer this when I come back</p>
					<div class="modes switch" role="group" aria-labelledby="{uid}-choice" {@attach thumb}>
						{#each AWAY_CHOICES as choice (choice.id)}
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={away.choice === choice.id}
								onclick={() => settings.set({ awaySummary: choice.id })}
							>
								{choice.name}
							</button>
						{/each}
					</div>
				</div>
				<button class="btn" data-kind="primary" type="button" onclick={close}>Done</button>
			</footer>
		</div>
	{/if}
</dialog>

<style>
	.away {
		width: min(580px, calc(100vw - 24px));
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		overflow: auto;
		overscroll-behavior: contain;
	}

	.away::backdrop {
		background: rgb(0 0 0 / 0.5);
		backdrop-filter: blur(2px);
	}

	.body {
		display: grid;
		gap: 22px;
		padding: 22px;
	}

	.head {
		display: grid;
		gap: 6px;
	}

	h2 {
		font-size: clamp(1.5rem, 5vw, 1.9rem);
		line-height: 1.1;
	}

	.lede {
		color: var(--text-secondary);
	}

	section {
		display: grid;
		gap: 10px;
	}

	h3 {
		margin: 0;
		color: var(--text-tertiary);
		font-size: 0.75rem;
	}

	.more {
		justify-self: start;
		color: var(--text-accent);
	}

	.rooms,
	.picks {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.rooms {
		display: grid;
		gap: 14px;
	}

	/* Each room wears its ink down its side, as its tile on Home does. */
	.room {
		display: grid;
		gap: 4px;
		padding-left: 12px;
		border-left: 4px solid var(--room);
	}

	.name {
		justify-self: start;
		color: var(--text-primary);
		font-weight: 800;
		text-decoration: none;
	}

	.name:hover {
		text-decoration: underline;
	}

	.line {
		margin: 0;
		color: var(--text-secondary);
	}

	.picks {
		display: grid;
		gap: 4px;
		margin-top: 2px;
	}

	.picks li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 8px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.picks a {
		color: var(--text-primary);
	}

	.note {
		min-width: 0;
	}

	/* The room's ink, as a notification wears it in the list. */
	.swatch {
		display: inline-block;
		width: 7px;
		height: 7px;
		margin-right: 6px;
		vertical-align: 1px;
		background: var(--room);
		border-radius: 1px;
	}

	.for-you {
		gap: 6px;
	}

	.faces {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.face {
		display: grid;
	}

	.more-faces {
		color: var(--text-secondary);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 14px;
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}

	.choice {
		display: grid;
		gap: 6px;
	}

	.choice p {
		margin: 0;
	}

	.modes {
		display: grid;
		grid-template-columns: repeat(3, auto);
		gap: 4px;
	}

	@media (max-width: 760px) {
		.away {
			width: calc(100vw - 16px);
			max-height: calc(100dvh - var(--inset-top) - 16px);
		}

		.body {
			padding: 18px;
		}
	}
</style>
