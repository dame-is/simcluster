<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { snippet, whoLine, type Note } from '#lib/notifications/notes.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { roomById, type RoomId } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import { still, thumb } from '#lib/ui/motion.ts';
	import { AWAY_WAYS, awayFor, busiest, headline, rhythmOf, summaryOf, whenWas } from './away.ts';
	import { away } from './away.svelte.ts';
	import AwayFloor from './AwayFloor.svelte';
	import AwayRhythm from './AwayRhythm.svelte';

	/**
	 * What happened while the member was away (./away.ts), opened from the
	 * card that offers it (./AwayNote.svelte) or from the overview.
	 *
	 * It is Home's floor as it was while they were gone (./AwayFloor.svelte):
	 * the rooms where something was added in their ink, with how much and
	 * who, and under it the time away as a strip (./AwayRhythm.svelte) that
	 * shows when. Beside it is one place at a time: the middle of the floor,
	 * which is what came for the member and who took part, or a room, with
	 * its line, a few things picked out of it and the way in. Pressing a room
	 * on the floor puts it there, and Next goes round them in Home's order.
	 * Everything in it goes to where it is, and going there puts the summary
	 * away.
	 *
	 * As it opens, the time away plays back in a few seconds: the line
	 * crosses the strip and the rooms fill as things were added, so it can
	 * be seen where it was busy and when. It plays again on asking, and not
	 * by itself where less motion is asked for. Whatever is drawn, the words
	 * say how it ended.
	 *
	 * It counts on to now while it is open, so something added as it is read
	 * is in it too. At its foot is how it is offered next time (a card, a
	 * notification, or not at all), the same choice as on the Rooms page in Settings.
	 *
	 * Drawn by the layout, for whoever is signed in. It drops in as the other
	 * dialogs do (`dialog.drop` in src/motion.css).
	 */

	type Stop = RoomId | 'you';

	/** How many of the notifications for the member are shown before the way to all of them. */
	const FOR_YOU = 4;
	/** How many faces before "and N more". */
	const FACES = 14;
	/** How long the time away takes to play back. */
	const REPLAY_MS = 2800;

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let place = $state<HTMLElement>();

	const me = $derived(store.me);
	const live = $derived.by(() => {
		const back = away.open ? away.at(clock.now) : null;
		return back && me
			? { back, summary: summaryOf(store.db, me.id, back.since, clock.now, notifications.notes) }
			: null;
	});
	/**
	 * The time away and what happened in it, worked out only while it is
	 * open, and kept for the moment it takes to close.
	 */
	const view = kept(() => live);
	const back = $derived(view.current?.back ?? null);
	const summary = $derived(view.current?.summary ?? null);
	const rhythm = $derived(back && summary ? rhythmOf(summary.rooms, back.since, clock.now) : null);
	const busy = $derived(rhythm ? busiest(rhythm, clock.now) : null);

	/* ── Where on the floor ── */

	let stop = $state<Stop>('you');
	const stops = $derived<Stop[]>(['you', ...(summary?.rooms.map((part) => part.room) ?? [])]);
	const part = $derived(
		stop === 'you' ? null : (summary?.rooms.find((p) => p.room === stop) ?? null)
	);
	const room = $derived(part ? (roomById(part.room) ?? null) : null);
	const index = $derived(Math.max(0, stops.indexOf(part ? stop : 'you')));
	const next = $derived(stops[(index + 1) % stops.length]);
	/** What a screen reader is told as the place beside the floor changes. */
	let told = $state('');

	function go(to: Stop) {
		stop = to;
		const there = to === 'you' ? null : summary?.rooms.find((p) => p.room === to);
		told = there
			? `${roomById(there.room)?.name}: ${there.line}`
			: `For you: ${summary?.forYou.length ? count(summary.forYou.length, 'notification') : 'nothing'}`;
		// In a narrow window the place is under the floor: bring it into view.
		if (place && matchMedia('(max-width: 860px)').matches)
			place.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
	}

	/* ── Playing the time away back ── */

	/** When the floor is drawn as of: the time away, played back, or Infinity for how it ended. */
	let at = $state(Infinity);
	let frame = 0;
	const playing = $derived(Number.isFinite(at));

	function play() {
		if (!back || !summary?.total || still()) return;
		cancelAnimationFrame(frame);
		const from = back.since;
		const to = clock.now;
		const start = performance.now();
		at = from;
		const step = (now: number) => {
			const k = (now - start) / REPLAY_MS;
			at = k >= 1 ? Infinity : from + (to - from) * k;
			if (k < 1) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
	}

	function settle() {
		cancelAnimationFrame(frame);
		at = Infinity;
	}

	const timeOf = (t: number) =>
		new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

	// Open when asked, from wherever, at the middle of the floor, and play the time away back.
	$effect(() => {
		const open = away.open && !!away.at(clock.now);
		untrack(() => {
			if (open && !dialog?.open) {
				stop = 'you';
				told = '';
				dialog?.showModal();
				// Once it has dropped in.
				setTimeout(() => {
					if (dialog?.open) play();
				}, 260);
			}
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
	onclose={() => {
		away.open = false;
		settle();
	}}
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
			{:else if summary && rhythm}
				<div class="main">
					<div class="where">
						<AwayFloor
							parts={summary.rooms}
							{at}
							picked={part ? stop : 'you'}
							{me}
							controls="{uid}-place"
							forYou={summary.forYou.length}
							onpick={go}
						/>
						{#if summary.total}
							<div class="when">
								<div class="when-head">
									<h3 class="kicker mono">When</h3>
									{#if playing}
										<span class="clock mono small" aria-hidden="true">{timeOf(at)}</span>
									{/if}
									<button
										class="btn replay"
										data-size="small"
										data-kind="quiet"
										type="button"
										onclick={() => (playing ? settle() : play())}
									>
										{#if playing}
											Skip
										{:else}
											<svg viewBox="0 0 16 16" aria-hidden="true">
												<path
													d="M2.6 8.8A5.5 5.5 0 1 0 4.1 4.1M2.25 2.25v2.6h2.6"
													fill="none"
													stroke="currentColor"
													stroke-width="1.6"
													stroke-linecap="round"
													stroke-linejoin="round"
												/>
											</svg>
											Play it back
										{/if}
									</button>
								</div>
								<AwayRhythm {rhythm} left={back.since} {at} picked={part ? stop : 'you'} />
								{#if busy}<p class="small muted">{busy}</p>{/if}
							</div>
						{/if}
					</div>

					<div class="place" id="{uid}-place" bind:this={place}>
						{#key part ? stop : 'you'}
							{#if part && room}
								<section class="stop" style:--room={room.color} aria-labelledby="{uid}-stop">
									<div class="stop-head">
										<span class="mark" aria-hidden="true"></span>
										<h3 id="{uid}-stop" class="display">{room.name}</h3>
									</div>
									{#if part.line}<p class="line">{part.line}</p>{/if}
									{#if part.picks.length}
										<ul class="picks">
											{#each part.picks as pick (pick.href + pick.text)}
												<li>
													<a class="pick" href={pick.href}>
														<span class="pick-text">{pick.text}</span>
														{#if pick.note}<span class="note small">{pick.note}</span>{/if}
													</a>
												</li>
											{/each}
										</ul>
									{/if}
									{#if part.people.length}
										<div class="faces" aria-label="Who: {whoLine(part.people.map((p) => p.name))}">
											{#each part.people.slice(0, FACES) as by (by.id)}
												<span class="face" title={by.name}><Disc author={by} size={28} /></span>
											{/each}
											{#if part.people.length > FACES}
												<span class="more-faces small mono">+{part.people.length - FACES}</span>
											{/if}
										</div>
									{/if}
									<a class="btn go" data-size="small" href={resolve(room.path)}>
										Go to {room.name}
										<svg viewBox="0 0 16 16" aria-hidden="true">
											<path
												d="M3 8h10M9 4l4 4-4 4"
												fill="none"
												stroke="currentColor"
												stroke-width="1.6"
												stroke-linecap="round"
												stroke-linejoin="round"
											/>
										</svg>
									</a>
								</section>
							{:else}
								<section class="stop" aria-labelledby="{uid}-stop">
									<div class="stop-head">
										<h3 id="{uid}-stop" class="display">For you</h3>
									</div>
									{#if summary.forYou.length}
										<ul class="notes">
											{#each summary.forYou.slice(0, FOR_YOU) as note (note.id)}
												{const from = $derived(roomById(note.room ?? ''))}
												{const href = $derived(note.href && client.link(note.href))}
												{const outside = $derived(!!href && /^https?:\/\//.test(href))}
												<li style:--room={from?.color ?? 'var(--text-tertiary)'}>
													{#if href}
														<a
															{href}
															target={outside ? '_blank' : undefined}
															rel={outside ? 'noopener noreferrer' : undefined}
														>
															{said(note)}
														</a>
													{:else}
														<span>{said(note)}</span>
													{/if}
													<span class="note small muted">
														<span class="swatch"></span>{where(note)}
													</span>
												</li>
											{/each}
										</ul>
										<a class="more small" href={resolve('/notifications')}>
											{summary.forYou.length > FOR_YOU
												? `${summary.forYou.length - FOR_YOU} more in your notifications`
												: 'All your notifications'}
										</a>
									{:else}
										<p class="small muted">Nothing came for you while you were away.</p>
									{/if}
									{#if summary.people.length}
										<h4 class="kicker mono">Who took part</h4>
										<div class="faces">
											{#each summary.people.slice(0, FACES) as by (by.id)}
												<span class="face" title={by.name}><Disc author={by} size={28} /></span>
											{/each}
											{#if summary.people.length > FACES}
												<span class="more-faces small mono">+{summary.people.length - FACES}</span>
											{/if}
										</div>
									{:else}
										<p class="small muted">Nobody added anything to the rooms.</p>
									{/if}
								</section>
							{/if}
						{/key}

						{#if stops.length > 1}
							<div class="steps">
								<span class="small mono muted">{index + 1} of {stops.length}</span>
								<button
									class="btn"
									data-size="small"
									type="button"
									aria-controls="{uid}-place"
									onclick={() => go(next)}
								>
									{next === 'you' ? 'Back to For you' : `Next: ${roomById(next)?.name}`}
									<svg viewBox="0 0 16 16" aria-hidden="true">
										<path
											d="M3 8h10M9 4l4 4-4 4"
											fill="none"
											stroke="currentColor"
											stroke-width="1.6"
											stroke-linecap="round"
											stroke-linejoin="round"
										/>
									</svg>
								</button>
							</div>
						{/if}
						<p class="sr-only" aria-live="polite">{told}</p>
					</div>
				</div>
			{/if}

			<footer class="foot">
				<div class="choice">
					<p class="small muted" id="{uid}-choice">Next time I come back, show this as</p>
					<div class="modes switch" role="group" aria-labelledby="{uid}-choice" {@attach thumb}>
						{#each AWAY_WAYS as way (way.id)}
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={away.way === way.id}
								onclick={() => settings.set({ awaySummary: way.id })}
							>
								{way.name}
							</button>
						{/each}
					</div>
					<a class="more small" href={resolve('/settings/rooms#away')}>
						How long away counts, in Settings
					</a>
				</div>
				<button class="btn" data-kind="primary" type="button" onclick={close}>Done</button>
			</footer>
		</div>
	{/if}
</dialog>

<style>
	.away {
		width: min(1080px, calc(100vw - 24px));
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
		gap: 20px;
		padding: 22px 24px;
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
		max-width: 62ch;
		color: var(--text-secondary);
	}

	h3.kicker,
	h4 {
		margin: 0;
		color: var(--text-tertiary);
		font-size: 0.75rem;
	}

	/* The floor and the strip on the left, the place beside them on the right. */
	.main {
		display: grid;
		grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
		gap: 28px;
		align-items: start;
	}

	.where,
	.when {
		display: grid;
		gap: 10px;
	}

	.where {
		gap: 18px;
	}

	.when-head {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 30px;
	}

	.clock {
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.replay {
		margin-left: auto;
	}

	.btn svg {
		width: 14px;
		height: 14px;
	}

	.place {
		display: grid;
		gap: 18px;
		scroll-margin: 16px;
	}

	.stop {
		display: grid;
		gap: 12px;
		animation: enter var(--motion-panel) var(--ease-soft);
	}

	@keyframes enter {
		from {
			opacity: 0;
			translate: 0 6px;
		}
	}

	.stop-head {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-bottom: 10px;
		border-bottom: 2px solid var(--room, var(--text-primary));
	}

	.stop-head h3 {
		font-size: 1.45rem;
		line-height: 1.1;
		color: color-mix(
			in srgb,
			var(--room, var(--text-primary)) var(--name-mix),
			var(--text-primary)
		);
	}

	/* The room's square, as at the head of its page. */
	.mark {
		width: 16px;
		height: 16px;
		background: var(--room);
		border-radius: 3px;
	}

	.line {
		color: var(--text-secondary);
	}

	.picks,
	.notes {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Something picked out of a room: a card in its ink, the whole of it a way there. */
	.pick {
		display: grid;
		gap: 2px;
		padding: 9px 12px;
		color: var(--text-primary);
		text-decoration: none;
		background: color-mix(in srgb, var(--room) 6%, var(--bg-elevated));
		border: var(--edge) solid color-mix(in srgb, var(--room) 35%, var(--border-subtle));
		border-left: 4px solid var(--room);
		border-radius: var(--radius-card);
		overflow-wrap: anywhere;
		transition:
			background var(--motion-quick) var(--ease-soft),
			translate var(--motion-quick) var(--ease-soft);
	}

	.pick:hover {
		background: color-mix(in srgb, var(--room) 12%, var(--bg-elevated));
		translate: 2px 0;
	}

	.pick-text {
		font-weight: 700;
	}

	.pick .note {
		color: var(--text-secondary);
	}

	.notes li {
		display: grid;
		gap: 1px;
		overflow-wrap: anywhere;
	}

	.notes a {
		color: var(--text-primary);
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

	.more {
		justify-self: start;
		color: var(--text-accent);
	}

	.faces {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 5px;
	}

	.face {
		display: grid;
	}

	.more-faces {
		color: var(--text-secondary);
	}

	.go {
		justify-self: start;
	}

	.steps {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding-top: 14px;
		border-top: 1px solid var(--border-subtle);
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

	.modes {
		display: grid;
		grid-template-columns: repeat(3, auto);
		gap: 4px;
	}

	@media (max-width: 860px) {
		.main {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		.place {
			padding-top: 4px;
		}
	}

	@media (max-width: 760px) {
		.away {
			width: calc(100vw - 16px);
			max-height: calc(100dvh - var(--inset-top) - 16px);
		}

		.body {
			padding: 18px 16px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.stop {
			animation: none;
		}

		.pick:hover {
			translate: none;
		}
	}
</style>
