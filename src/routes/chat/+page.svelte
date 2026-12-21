<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { REMOVES } from '#lib/atproto/labels.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { nameOf as nameOfDid } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Message } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { snippet } from '#lib/notifications/notes.ts';
	import { roomById } from '#lib/rooms.ts';
	import PresencePop from '#lib/settings/PresencePop.svelte';
	import MentionField from '#lib/talk/MentionField.svelte';
	import type { Mentionable } from '#lib/talk/mentions.ts';
	import PinIcon from '#lib/talk/PinIcon.svelte';
	import { land, landing } from '#lib/talk/landing.svelte.ts';
	import { pinLine, pinnedUntil, type Pin } from '#lib/talk/pins.ts';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import RichText from '#lib/talk/RichText.svelte';
	import { lineAnchor, lineHref } from '#lib/talk/spots.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import { EASE, fold, PANEL, play, pop, still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * The chat: one log of lines, newest at the foot, and a box to say
	 * something in.
	 *
	 * A new line does not just appear. The log moves up by the line's height
	 * and the line comes in under it. Your own line shows at once, in grey
	 * while it is on its way to your server and in ink once it is saved; if
	 * your server refuses it, it is taken out of the log and its words go
	 * back into the box.
	 *
	 * The log keeps to its foot only while you are there. Scrolled up to read
	 * back, new lines do not pull you down: a tag over the foot counts them,
	 * and takes you there when it is pressed.
	 *
	 * Links in a line are links, and mentions of members are marked
	 * (src/lib/talk). Typing @ in the box lists members to mention, whoever
	 * is here first; @@ lists members to call to the chat, whoever is around
	 * elsewhere first, and a member called that way gets a card wherever
	 * they are on the site (src/lib/talk/Summons.svelte). Each line takes
	 * emoji reactions, from the face beside its menu.
	 *
	 * Lines the group has pinned (src/lib/talk/pins.ts) sit in a strip over
	 * the log, the latest pinned first, with the rest a press away; each goes
	 * to its line in the log, which is marked down its side while it is
	 * pinned. A pin for a set time leaves the strip by itself when it is up.
	 * Whoever may pin gets Pin and Unpin in a line's menu, and, signed in as
	 * the group, Unpin in the strip too.
	 *
	 * Each line has an address of its own (`/chat#line-…`, from Copy link in
	 * its menu), and a link to it brings the log to the line and lights it
	 * (src/lib/talk/landing.svelte.ts). A link in a line to another place on
	 * the site is drawn as that place (src/lib/talk/SpotLink.svelte).
	 */

	const room = roomById('chat')!;

	let draft = $state('');
	let field = $state<HTMLTextAreaElement>();
	const here = $derived(presence.in('chat'));

	/** Who to list first after @: whoever is here, then whoever spoke last. */
	const first = $derived([
		...new Set([
			...here.filter((p) => !p.you).map((p) => p.did),
			...store.db.messages
				.slice(-40)
				.reverse()
				.map((m) => m.by.id)
		])
	]);
	/** Who to list first after @@: whoever is around and not here, latest first. */
	const firstCalled = $derived(
		presence.people.filter((p) => !p.you && p.place !== 'chat').map((p) => p.did)
	);

	/** The line whose tools are up, where nothing can point: the one last pressed. */
	let picked = $state<string | null>(null);

	function pick(event: MouseEvent, id: string) {
		if (!matchMedia('(hover: none)').matches) return;
		if ((event.target as Element).closest('a, button, input, textarea')) return;
		picked = picked === id ? null : id;
	}

	/** Where someone in the list is, if they are around: so a call goes to someone who can come. */
	function whereIs(person: Mentionable, summon: boolean): string | null {
		const there = presence.people.find((p) => !p.you && p.did === person.did);
		if (!there) return null;
		if (there.place === 'chat') return summon ? 'here already' : 'here';
		return there.place === 'floor' ? 'on Home' : `in ${roomById(there.place)?.name ?? 'a room'}`;
	}

	// Lines from one person within five minutes run together under one name.
	const GAP = 5 * 60_000;
	const lines = $derived(
		store.db.messages.map((message, i, all) => {
			const before: Message | undefined = all[i - 1];
			return {
				message,
				lead: !before || before.by.id !== message.by.id || message.at - before.at > GAP
			};
		})
	);

	/* ── Pinned lines ── */

	/**
	 * What the group has pinned in the chat, latest pinned first. A pinned
	 * line older than the log holds is looked up in the rooms, unless the
	 * group has hidden it; one the rooms do not have is left out.
	 */
	const pinned = $derived(
		(store.shared?.pins ?? []).flatMap((pin) => {
			if (pin.on !== 'message') return [];
			const inLog = store.db.messages.find((m) => m.id === pin.id);
			const message = inLog ?? olderLine(pin);
			return message ? [{ pin, message, inLog: !!inLog }] : [];
		})
	);
	const pinnedIds = $derived(new Set(pinned.map(({ pin }) => pin.id)));

	function olderLine(pin: Pin): Message | null {
		const shared = store.shared;
		const valid = shared?.peek(pin.uri);
		if (!shared || valid?.kind !== 'message') return null;
		if (shared.labels.some((label) => label.uri === pin.uri && REMOVES.has(label.val))) return null;
		const at = Date.parse(valid.value.createdAt);
		const repo = valid.rec.repo;
		return {
			id: pin.id,
			by: { id: repo, name: nameOfDid(repo) },
			text: valid.value.text,
			at: Number.isFinite(at) ? at : 0
		};
	}

	/** Whether every pinned line is listed in the strip, or only the latest. */
	let allPins = $state(false);
	const shownPins = $derived(allPins ? pinned : pinned.slice(0, 1));

	$effect(() => {
		if (pinned.length < 2) untrack(() => (allPins = false));
	});

	/** Go to a pinned line in the log, and light it for a moment so it can be found. */
	function goTo(id: string) {
		const line = document.getElementById(lineAnchor(id));
		if (line) void land(line);
	}

	/* ── A link to one line (#line-…), as Copy link and the notifications give ── */

	const target = $derived.by(() => {
		const hash = page.url.hash.slice(1);
		if (!hash.startsWith('line-')) return null;
		return store.db.messages.find((m) => lineAnchor(m.id) === hash)?.id ?? null;
	});
	/** The line and the press last landed on, so a line is brought into view once for each. */
	let reached = '';

	// Brought into view and lit: on arriving, once the rooms are read, and each time a link to it is pressed.
	$effect(() => {
		const id = target;
		const key = `${id} ${landing.n}`;
		if (!id || key === reached) return;
		reached = key;
		void tick().then(() => goTo(id));
	});

	function send(event?: SubmitEvent) {
		event?.preventDefault();
		if (store.say(draft)) draft = '';
	}

	// A line the member's server refused: its words go back into the box, ahead of anything typed since.
	$effect(() => {
		if (!store.shared?.refused) return;
		untrack(() => {
			const text = store.shared?.takeRefused();
			if (!text) return;
			draft = draft.trim() ? `${text}\n${draft}` : text;
			// The box's edge shows, for a moment, that something came back.
			play(field, [{ borderColor: 'var(--danger)' }, {}], { duration: 900, easing: EASE.soft });
		});
	});

	// The bones of a chat: for each speaker a name's width in pixels, then how much of the line each thing said fills.
	const SAID = [
		[92, 58],
		[64, 34, 72],
		[118, 46],
		[76, 82, 40],
		[92, 28]
	];

	/** The log, as a window onto its lines. */
	let log = $state<HTMLElement>();
	/** Whether the reader is at the foot of the log, give or take a line. */
	let atFoot = true;
	/** How many lines have come in while the reader was further up. */
	let unread = $state(0);
	/** How many lines the log held, and how tall they stood, when it was last looked at. */
	let held = 0;
	let stood = 0;

	const footOf = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight;

	function onscroll() {
		if (!log) return;
		atFoot = footOf(log) < 24;
		if (atFoot) unread = 0;
	}

	function toFoot() {
		log?.scrollTo({ top: log.scrollHeight, behavior: still() ? 'auto' : 'smooth' });
	}

	/**
	 * Whenever lines arrive: at the foot, the log moves up to make room and
	 * the new lines come in under it; further up, they are only counted.
	 * Someone's own line always takes them to the foot.
	 */
	function follow(node: HTMLElement) {
		const all = store.db.messages;
		const last = all.at(-1);
		untrack(() => {
			const added = all.length - held;
			const first = held === 0;
			const mine = !!last && last.by.id === store.me?.id && store.sending(last.id);
			held = all.length;
			if (added > 0 && !first && !atFoot && !mine) {
				unread += added;
			} else if (atFoot || mine || first) {
				node.scrollTop = node.scrollHeight;
				atFoot = true;
				unread = 0;
				if (added > 0 && !first) arrive(node, added, mine);
			}
			stood = node.scrollHeight;
		});
	}

	/** The log goes up by what the new lines add, and they come in with it. */
	function arrive(node: HTMLElement, added: number, mine: boolean) {
		const run = node.firstElementChild;
		const up = Math.min(node.scrollHeight - stood, node.clientHeight);
		if (!run || up <= 0) return;
		const timing = { duration: PANEL, easing: EASE.move };
		play(run, [{ transform: `translateY(${up}px)` }, { transform: 'none' }], timing);
		// Someone else's line fades in a little way under its place. Your own comes up whole, out of the box's edge.
		if (mine) return;
		for (const line of [...run.children].slice(-added)) {
			play(
				line,
				[
					{ opacity: 0, transform: `translateY(${10 - up}px)` },
					{ opacity: 1, transform: 'none' }
				],
				timing
			);
		}
	}
</script>

<RoomShell {room}>
	{#snippet bones()}
		<div class="chat">
			<div class="card log">
				<div class="lines">
					{#each SAID as [name, ...said], i (i)}
						<div class="line" data-lead>
							<i class="bone" data-shape="disc" style:--bone-s="30px"></i>
							<div>
								<i class="bone" style:--bone-w="{name}px"></i>
								{#each said as w, j (j)}
									<i class="bone" style:--bone-w="{w}%"></i>
								{/each}
							</div>
						</div>
					{/each}
				</div>
				<div class="compose">
					<i class="bone" data-shape="block"></i>
					<p class="small keys"><i class="bone" style:--bone-w="19em"></i></p>
				</div>
			</div>
			<div class="who">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="5.5em"></i></h3>
				<ul>
					{#each [54, 40, 62] as w (w)}
						<li>
							<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
							<i class="bone" style:--bone-w="{w}%"></i>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}

	<div class="chat">
		<section class="card log" aria-label="Messages">
			{#if pinned.length}
				<div class="pins" data-all={allPins || undefined} in:fold out:fold>
					<h3 class="sr-only">Pinned</h3>
					<ul>
						{#each shownPins as { pin, message, inLog } (pin.uri)}
							<li class="pin" in:fold out:fold>
								<PinIcon class="pin-icon" />
								{#if inLog}
									<button class="pin-go" type="button" onclick={() => goTo(message.id)}>
										<span class="pin-who">{message.by.name}</span>
										<span class="pin-says">{snippet(message.text, 240)}</span>
										<span class="sr-only">. Go to the line</span>
									</button>
								{:else}
									<span class="pin-go" title="Older than the lines the chat shows">
										<span class="pin-who">{message.by.name}</span>
										<span class="pin-says">{snippet(message.text, 240)}</span>
									</span>
								{/if}
								<span class="pin-until small muted" title={pinLine(pin, clock.now)}>
									{pin.until === null ? 'Pinned' : pinnedUntil(pin.until, clock.now)}
								</span>
								{#if moderation.canPin && moderation.asGroup}
									<button
										class="pin-off"
										type="button"
										title="Unpin"
										disabled={moderation.busy}
										onclick={() => moderation.unpin(pin.uri)}
									>
										<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
											<path
												d="m4 4 8 8m0-8-8 8"
												fill="none"
												stroke="currentColor"
												stroke-width="1.6"
											/>
										</svg>
										<span class="sr-only">Unpin the line from {message.by.name}</span>
									</button>
								{/if}
							</li>
						{/each}
					</ul>
					{#if pinned.length > 1}
						<button
							class="pin-more"
							type="button"
							aria-expanded={allPins}
							onclick={() => (allPins = !allPins)}
						>
							{allPins ? 'Fewer' : `${pinned.length} pinned`}
							<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
								<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
							</svg>
						</button>
					{/if}
				</div>
			{/if}
			<div class="window">
				<div class="lines" bind:this={log} {onscroll} {@attach follow} {@attach fades}>
					<ol class="run">
						{#each lines as { message, lead } (message.id)}
							<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (a press on a line, where nothing can point, brings up its tools; with keys, Tab reaches them) -->
							<li
								class="line"
								id={lineAnchor(message.id)}
								data-lead={lead || undefined}
								data-sending={store.sending(message.id) || undefined}
								data-picked={picked === message.id || undefined}
								data-pinned={pinnedIds.has(message.id) || undefined}
								data-target={target === message.id || undefined}
								onclick={(event) => pick(event, message.id)}
							>
								{#if lead}
									<Disc author={message.by} size={30} peek />
								{/if}
								<div class="said">
									{#if lead}<Byline by={message.by} at={message.at} />{/if}
									{#if pinnedIds.has(message.id)}<span class="sr-only">Pinned. </span>{/if}
									<RichText text={message.text} summons />
									<Reactions
										class="line-reactions"
										on="message"
										id={message.id}
										what="the line from {message.by.name}"
									/>
								</div>
								{#if !store.sending(message.id)}
									<div class="line-tools">
										<ReactButton
											on="message"
											id={message.id}
											what="the line from {message.by.name}"
										/>
										<ModMenu
											collection={COLLECTIONS.message}
											id={message.id}
											by={message.by}
											what="this line"
											link={lineHref(message.id)}
											pinnable
										/>
									</div>
								{/if}
							</li>
						{/each}
					</ol>
				</div>
				{#if unread}
					<button class="pill unread" type="button" in:pop out:pop onclick={toFoot}>
						<Roll value={unread} /> new
						<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
							<path
								d="M8 3v9m-3.5-3.5L8 12l3.5-3.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.6"
							/>
						</svg>
						<span class="sr-only">. Go to the newest line</span>
					</button>
				{/if}
			</div>

			<div class="compose">
				{#if store.me}
					<form onsubmit={send}>
						<label class="sr-only" for="chat-draft">Message</label>
						<MentionField
							id="chat-draft"
							rows={1}
							maxlength={2000}
							enterSends
							enterkeyhint="send"
							summons
							{first}
							{firstCalled}
							note={whereIs}
							placeholder={display.phone ? 'Say something' : `Say something as ${store.me.name}`}
							bind:field
							bind:value={draft}
						/>
						<button class="btn" data-kind="primary" type="submit" disabled={!draft.trim()}>
							Send
						</button>
					</form>
					<p class="small muted keys">
						Enter sends. Shift and Enter starts a new line. @ mentions someone, @@ calls them to the
						chat, and # links to a room, a thread or a poll.
					</p>
				{/if}
			</div>
		</section>

		<aside class="who" aria-label="Here now">
			<h3>Here now</h3>
			<ul>
				<!-- Someone who comes in opens their own row, and it closes behind someone who leaves, so
				     the rows under them and the note under the list move with it. Nobody changes places in
				     this list, so its rows are not moved about. -->
				{#each here as person (person.key)}
					<li in:fold out:fold>
						{#if person.you}
							<!-- Your own row opens your status and who sees where you are. -->
							<PresencePop class="mine">
								<Disc {person} size={26} badge={false} />
								<PersonName {person} class="name" />
								<span class="pill">{person.hidden ? 'you, hidden' : 'you'}</span>
							</PresencePop>
						{:else}
							<!-- Anyone else's opens their card. -->
							<PeekButton class="them" did={person.did} name={nameOf(person)}>
								<Disc {person} size={26} badge={false} />
								<PersonName {person} />
							</PeekButton>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="small muted">Members who have the site open, by where they last were.</p>
		</aside>
	</div>
</RoomShell>

<style>
	.chat {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 7);
		gap: var(--cell);
		align-items: start;
	}

	.log {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		/* What is left of the window under the site's bar, the room's name and the space round the card. */
		height: calc(100dvh - var(--bar-h) - var(--cell) * 5);
		min-height: calc(var(--cell) * 8);
		overflow: hidden;
	}

	/* With lines pinned, their strip takes the top of the card, over the log. */
	.log:has(> .pins) {
		grid-template-rows: auto minmax(0, 1fr) auto;
	}

	.pins {
		display: flex;
		align-items: flex-start;
		gap: 4px;
		padding: 6px 10px 6px 16px;
		background: color-mix(in srgb, var(--room) 7%, var(--bg-elevated));
		border-bottom: 1px solid var(--border-subtle);
	}

	.pins ul {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	/* All of them listed: as many as fit in a few lines, and the rest scroll. */
	.pins[data-all] ul {
		max-height: 11.5em;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.pin {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 4px 8px;
		min-height: 32px;
	}

	.pins :global(.pin-icon) {
		flex: none;
		color: var(--room);
	}

	.pin-go {
		display: flex;
		gap: 8px;
		min-width: 0;
		padding: 4px 6px;
		margin-left: -6px;
		font: inherit;
		font-size: 0.92rem;
		color: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	button.pin-go {
		cursor: pointer;
	}

	@media (hover: hover) {
		button.pin-go:hover {
			background: color-mix(in srgb, var(--room) 10%, transparent);
		}
	}

	.pin-who {
		flex: none;
		font-weight: 600;
	}

	.pin-says {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.pin-until {
		white-space: nowrap;
	}

	.pin-off,
	.pin-more {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 28px;
		padding: 0 8px;
		font: inherit;
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--text-secondary);
		white-space: nowrap;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.pin-off {
		width: 28px;
		padding: 0;
	}

	.pin-more {
		flex: none;
		margin-top: 2px;
	}

	.pin-more svg {
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.pin-more[aria-expanded='true'] svg {
		rotate: 180deg;
	}

	@media (hover: hover) {
		.pin-off:hover:not(:disabled),
		.pin-more:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.pin-off:disabled {
		cursor: default;
		opacity: 0.6;
	}

	/* A line that is pinned, marked down its side in the room's colour. */
	.line[data-pinned]::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 -10px;
		width: 3px;
		background: var(--room);
		border-radius: 2px;
	}

	.line[data-lead][data-pinned]::before {
		top: 14px;
	}

	/* The line the address points to, tinted a little, so it can be found again. */
	.line[data-target] {
		background: color-mix(in srgb, var(--room) 8%, transparent);
		border-radius: var(--radius-control);
	}

	/* The log's window: the lines scroll in it, and the tag for new ones sits over its foot. */
	.window {
		position: relative;
		display: grid;
		min-height: 0;
	}

	.lines {
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding: 16px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.unread {
		position: absolute;
		bottom: 10px;
		left: 50%;
		margin-left: -3.2em;
		padding: 6px 10px;
		color: var(--on-room);
		background: var(--room);
		border-color: var(--room);
		box-shadow: var(--shadow-pop);
		cursor: pointer;
	}

	/* The first line sits at the bottom of a short chat, as the latest always does. */
	.lines > :first-child {
		margin-top: auto;
	}

	.line {
		position: relative;
		padding: 0 16px 0 42px;
	}

	.line[data-lead] {
		display: grid;
		grid-template-columns: 30px minmax(0, 1fr);
		gap: 12px;
		padding: 14px 16px 0 0;
	}

	.said {
		min-width: 0;
	}

	/* A line's reactions, under its words. */
	.said :global(.line-reactions) {
		margin: 4px 0 2px;
	}

	/*
	 * A line's tools (react, and the menu with Report, and Hide for a
	 * moderator) float over its top right corner while the line is pointed
	 * at or has the focus, or one of them is open. Where nothing can point,
	 * they come up on the line that was last pressed.
	 */
	.line-tools {
		position: absolute;
		top: -12px;
		right: 8px;
		z-index: 1;
		display: flex;
		gap: 2px;
		padding: 2px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-pop);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.line[data-lead] .line-tools {
		top: 2px;
	}

	.line:focus-within .line-tools,
	.line[data-picked] .line-tools,
	.line-tools:has(:global(:popover-open)),
	.line-tools:has(:global([aria-expanded='true'])) {
		opacity: 1;
		pointer-events: auto;
	}

	@media (hover: hover) {
		.line:hover .line-tools {
			opacity: 1;
			pointer-events: auto;
		}
	}

	/* Your own line is grey while it is on its way to your server, and turns to ink when it is saved. */
	.line {
		transition: color var(--motion-panel) var(--ease-soft);
	}

	.line[data-sending] {
		color: var(--text-tertiary);
	}

	.compose {
		display: grid;
		gap: 6px;
		padding: 14px 20px 16px;
		background: var(--surface-subtle);
		border-top: 1px solid var(--border-subtle);
	}

	form {
		display: flex;
		gap: 8px;
		align-items: end;
	}

	form > :global(.mention-field) {
		flex: 1;
		min-width: 0;
	}

	form :global(textarea) {
		max-height: 9em;
		field-sizing: content;
		resize: none;
	}

	.who {
		display: grid;
		gap: 12px;
	}

	.who ul {
		display: grid;
		gap: 8px;
	}

	.who li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}

	.who li :global(.mine),
	.who li :global(.them) {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 10px;
		min-width: 0;
		margin: -4px;
		padding: 4px;
		border-radius: var(--radius-control);
	}

	.who li :global(.mine:hover),
	.who li :global(.them:hover) {
		background: var(--bg-secondary);
	}

	.who li :global(.name),
	.who li :global(.them .named) {
		flex: 1;
	}

	@media (max-width: 760px) {
		.chat {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		/* The card runs from under the room's name to just over the dock, with what is typed nearest the thumb. */
		.log {
			height: calc(100dvh - var(--chrome-h) - var(--cell) * 2.5);
			min-height: calc(var(--cell) * 6);
		}

		.lines {
			padding: 12px 14px;
		}

		.compose {
			padding: 10px;
		}

		.pins {
			position: relative;
			padding: 4px 6px 4px 12px;
		}

		/* The count goes to the foot of the strip, beside how long the last pin stays, so what is pinned has the width. */
		.pin-more {
			position: absolute;
			right: 6px;
			bottom: 2px;
			min-height: 26px;
			margin: 0;
		}

		/* On a phone how long a pin stays goes under what it says. */
		.pin {
			grid-template-columns: auto minmax(0, 1fr) auto;
			row-gap: 0;
		}

		.pin-until {
			grid-row: 2;
			grid-column: 2;
			margin-top: -4px;
			padding-bottom: 4px;
		}

		.pin-off {
			grid-row: 1;
			grid-column: 3;
			width: 36px;
			min-height: 36px;
		}

		.line[data-pinned]::before {
			left: -7px;
		}

		/* A phone's keyboard has no Shift and Enter to explain. */
		.keys {
			display: none;
		}

		.who {
			display: none;
		}
	}
</style>
