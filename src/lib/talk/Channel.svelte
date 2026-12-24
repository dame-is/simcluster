<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { uriOfId } from '#lib/atproto/addresses.ts';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { REMOVES } from '#lib/atproto/labels.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { handleName, nameOf as nameOfDid } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { presence, type Place } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { LINE_PICTURES, type Author, type Message, type Veil } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import { looked } from '#lib/news/looked.svelte.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import Viewer, { type Standing } from '#lib/photos/Viewer.svelte';
	import AskToTell from '#lib/push/AskToTell.svelte';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { EASE, fold, PANEL, play, pop, still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import {
		channelName,
		channelOf,
		linesIn,
		MAIN,
		newAtFoot,
		roomOf,
		type ChannelId,
		type Mark
	} from './channels.ts';
	import { talk } from './channels.svelte.ts';
	import { fromAfterMore, fromAtFirst, fromToReach, heldBefore, wantsMore } from './drawn.ts';
	import EmojiButton from './EmojiButton.svelte';
	import { land, landing } from './landing.svelte.ts';
	import { LINE, LINE_BYTES, lineOverBy } from './length.ts';
	import LinePictures from './LinePictures.svelte';
	import MentionField from './MentionField.svelte';
	import type { Mentionable } from './mentions.ts';
	import { lineGist } from './pictures.ts';
	import PictureTray from './PictureTray.svelte';
	import PinIcon from './PinIcon.svelte';
	import { pinLine, pinnedUntil } from './pins.ts';
	import ReactButton from './ReactButton.svelte';
	import Reactions from './Reactions.svelte';
	import { putBack, type RefusedLine } from './refused.ts';
	import RichText from './RichText.svelte';
	import { lineAnchor, lineHref } from './spots.ts';

	/**
	 * One room's channel (./channels.ts): its log of lines, newest at the
	 * foot, and a box to say something in. The chat room shows one at a
	 * time, with the list of them beside it (src/routes/chat), and a room
	 * shows its own in the chat that opens over it (./ChannelPanel.svelte).
	 *
	 * The log keeps to its foot only while you are there, and then the channel
	 * counts as read (./channels.svelte.ts). Scrolled up to read back, new
	 * lines do not pull you down: a tag over the foot counts them, and takes
	 * you there when it is pressed.
	 *
	 * Each line is signed with its writer's handle, the way a mention of them
	 * is written, rather than the name they go by.
	 *
	 * Any line can be replied to, from the arrow among its tools. The reply
	 * goes at the foot like any other line, under a small line saying whose
	 * line it answers and how that starts.
	 *
	 * A line can carry up to four pictures, chosen from the button beside the
	 * box, pasted into it or dropped on the chat (./PictureTray.svelte). They
	 * show under its words as a print, or as a pile of them
	 * (./LinePictures.svelte), and a press opens them larger, out of their
	 * place in the log and back into it (src/lib/photos/Viewer.svelte). A
	 * member can delete a line of their own, from its menu.
	 *
	 * Beside the box a button opens the emoji picker, to put emoji in what is
	 * being written (./EmojiButton.svelte). A phone goes without it: its own
	 * keyboard has emoji, and the box needs the width. While it is being
	 * written in there, or holds anything, the box has a row of its own as
	 * wide as the card, with pictures and Send under it, so a long line is a
	 * few wide rows and not a tall narrow column between two buttons. On the
	 * smallest phones it is laid out so all the time. The box grows with what
	 * is in it, up to a few whole lines, and then scrolls. A browser that
	 * doesn't grow it by itself has it measured and made that tall here.
	 *
	 * Lines from someone hidden from you (src/lib/blocks) are a stub, and a
	 * run of them one stub. Lines the group has pinned (./pins.ts) sit in a
	 * strip over the log, and each goes to its line in it.
	 *
	 * A long log is drawn from its foot: the latest lines when it opens, and
	 * the older ones as the reader goes back towards them (./drawn.ts).
	 */
	let {
		channel,
		place,
		compact = false,
		head
	}: {
		channel: ChannelId;
		/** Where the person reading is: who is there is "here", for mentions and calls. */
		place: Place;
		/** Drawn small, in the chat over a room. */
		compact?: boolean;
		/** Anything to put at the top, over the pins and the log. */
		head?: Snippet;
	} = $props();

	const uid = $props.id();
	const room = $derived(roomOf(channel));
	/** Where a line said here goes, as the box and the log say it: "the chat", or the room by name. */
	const where = $derived(channel === MAIN ? 'the chat' : room.name);

	let draft = $state(untrack(() => talk.draft(channel)));
	let field = $state<HTMLTextAreaElement>();
	let box = $state<MentionField>();
	$effect(() => talk.keep(channel, draft));
	/** Whether the browser makes a box as tall as what is in it by itself (`field-sizing`). */
	const grows = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

	/** Make the box as tall as what is in it. The stylesheet says how tall it may get. */
	function fit(box: HTMLTextAreaElement) {
		box.style.height = 'auto';
		box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
	}

	// Where the browser doesn't, the box is measured and made that tall here: as its words change,
	$effect(() => {
		void draft;
		if (!field) return;
		if (!grows) fit(field);
		// A browser brings the line being written into view and no further, which leaves the last
		// line against the foot of a box that has grown as tall as it goes: its foot is shown too.
		if (field.selectionEnd === field.value.length) field.scrollTop = field.scrollHeight;
	});

	// and as its width does, which is when it takes a row of its own on a phone.
	$effect(() => {
		const box = field;
		if (grows || !box) return;
		let width = box.clientWidth;
		const watch = new ResizeObserver(() => {
			if (box.clientWidth === width) return;
			width = box.clientWidth;
			fit(box);
		});
		watch.observe(box);
		return () => watch.disconnect();
	});
	/** The line the box is replying to, by id, or null for a line of its own. */
	let replyTo = $state<string | null>(untrack(() => talk.replyingTo(channel)));
	$effect(() => talk.keepReply(channel, replyTo));

	/** The pictures chosen to go with the line being written (./tray.svelte.ts). */
	const tray = untrack(() => talk.tray(channel));
	/** Whether a file is being dragged over the chat, to drop on it. */
	let dragging = $state(false);

	/** What the chat calls someone: their handle (src/lib/atproto/names.svelte.ts). */
	const who = (author: Author) => handleName(author.id);

	const said = $derived(linesIn(store.db.messages, channel));
	const here = $derived(presence.in(place));

	/** Who to list first after @: whoever is here, then whoever spoke last in this channel. */
	const first = $derived([
		...new Set([
			...here.filter((p) => !p.you).map((p) => p.did),
			...said
				.slice(-40)
				.reverse()
				.map((m) => m.by.id)
		])
	]);
	/** Who to list first after @@: whoever is around and not here, latest first. */
	const firstCalled = $derived(
		presence.people.filter((p) => !p.you && p.place !== place).map((p) => p.did)
	);

	// This channel is the one on the screen, for as long as it is.
	$effect(() => {
		talk.viewing = channel;
		return () => {
			if (talk.viewing === channel) talk.viewing = null;
		};
	});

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
		if (there.place === place) return summon ? 'here already' : 'here';
		return there.place === 'floor' ? 'on Home' : `in ${roomById(there.place)?.name ?? 'a room'}`;
	}

	/** A line in the log, standing in the channel's order (`at`, `id`) where its first message does. */
	type Line = Mark &
		(
			| { kind: 'said'; message: Message; lead: boolean }
			| { kind: 'veil'; veil: Veil; ids: string[]; by: Set<string> }
		);

	// Lines from one person within five minutes run together under one name, except a reply, which
	// always starts afresh, so what it answers sits over a name. Lines from someone hidden run
	// together as one stub, whoever wrote them, and the line after a stub starts afresh.
	const GAP = 5 * 60_000;
	const lines = $derived.by(() => {
		const out: Line[] = [];
		let before: Message | undefined;
		for (const message of said) {
			const veil = hidden.veilOf(message);
			if (veil) {
				const last = out.at(-1);
				if (last?.kind === 'veil' && last.veil === veil) {
					last.ids.push(message.id);
					last.by.add(message.by.id);
				} else {
					out.push({
						kind: 'veil',
						key: `veil ${message.id}`,
						at: message.at,
						id: message.id,
						veil,
						ids: [message.id],
						by: new Set([message.by.id])
					});
				}
				before = undefined;
				continue;
			}
			out.push({
				kind: 'said',
				key: message.id,
				at: message.at,
				id: message.id,
				message,
				lead:
					!before ||
					!!message.parent ||
					before.by.id !== message.by.id ||
					message.at - before.at > GAP
			});
			before = message;
		}
		return out;
	});

	/* ── Pinned lines ── */

	/**
	 * What the group has pinned in this channel, latest pinned first. A
	 * pinned line older than the log holds is looked up in the rooms; one the
	 * rooms do not have is left out.
	 */
	const pinned = $derived(
		(store.shared?.pins ?? []).flatMap((pin) => {
			if (pin.on !== 'message') return [];
			const inLog = said.find((m) => m.id === pin.id);
			const message = inLog ?? olderLine(pin.uri, pin.id);
			return message && message.channel === channel ? [{ pin, message, inLog: !!inLog }] : [];
		})
	);
	const pinnedIds = $derived(new Set(pinned.map(({ pin }) => pin.id)));

	/**
	 * A line older than the log holds, looked up in the rooms by its address
	 * (`uri`) and id: for a pin, or for what a reply answers.
	 */
	function olderLine(uri: string | null, id: string): Message | null {
		const shared = store.shared;
		const valid = uri ? shared?.peek(uri) : null;
		if (!shared || valid?.kind !== 'message') return null;
		if (shared.labels.some((label) => label.uri === uri && REMOVES.has(label.val))) return null;
		const lineChannel = channelOf(valid.value.channel);
		if (!lineChannel) return null;
		const at = Date.parse(valid.value.createdAt);
		const repo = valid.rec.repo;
		// Read past the rooms' own screening (src/lib/blocks), so it is done here.
		const sight = hidden.sight(repo);
		if (sight === 'wait') return null;
		const gone = sight === 'block';
		return {
			id,
			by: { id: repo, name: gone ? '' : nameOfDid(repo) },
			// Read only for how it starts, so a line of pictures alone says how many it is.
			text: gone ? '' : lineGist({ text: valid.value.text, pictures: valid.value.images }),
			at: Number.isFinite(at) ? at : 0,
			channel: lineChannel,
			...(sight ? { veil: sight } : {})
		};
	}

	/* ── Replies ── */

	const byId = $derived(new Map(said.map((m) => [m.id, m])));

	/**
	 * What a reply answers, as the chat can show it: the line, from the log or
	 * older than it, with how much of it the member may see; or nothing the
	 * rooms have (deleted, taken down by the group, or not read yet).
	 */
	type Answered =
		{ kind: 'line'; message: Message; inLog: boolean; veil: Veil | null } | { kind: 'missing' };

	function answered(id: string): Answered {
		const inLog = byId.get(id);
		const message = inLog ?? olderLine(uriOfId(COLLECTIONS.message, id), id);
		if (!message || message.channel !== channel) return { kind: 'missing' };
		return { kind: 'line', message, inLog: !!inLog, veil: hidden.veilOf(message) };
	}

	const replying = $derived(replyTo ? answered(replyTo) : null);

	function replyToLine(id: string) {
		replyTo = id;
		picked = null;
		field?.focus();
	}

	/** Whether every pinned line is listed in the strip, or only the latest. */
	let allPins = $state(false);
	const shownPins = $derived(allPins ? pinned : pinned.slice(0, 1));

	$effect(() => {
		if (pinned.length < 2) untrack(() => (allPins = false));
	});

	async function goTo(id: string) {
		// One of the older lines, not drawn yet: the log is drawn back to it first.
		const at = lines.findIndex((line) =>
			line.kind === 'said' ? line.id === id : line.ids.includes(id)
		);
		if (at >= 0 && at < held) {
			from = fromToReach(lines, from, at);
			await tick();
		}
		const line = document.getElementById(lineAnchor(id));
		if (!line) return;
		// And far enough past it that nothing more is drawn while the log moves to it: a
		// batch drawn then would put the log's place right, and stop the move short.
		const run = log?.firstElementChild;
		while (log && run && held > 0) {
			const above = line.getBoundingClientRect().top - run.getBoundingClientRect().top;
			if (!wantsMore(held, above - log.clientHeight / 2, log.clientHeight)) break;
			earlier();
			await tick();
		}
		// The log is left to the move until it is over. Put back at its foot meanwhile, as
		// each record read while the rooms catch up would have it, the move stopped where it began.
		const trip = ++trips;
		going = trip;
		await land(line);
		// The scroll that drawing back to the line made ends first, and is told of in the next
		// frame: that is not this one ending.
		await new Promise(requestAnimationFrame);
		if (going !== trip) return;
		const over = () => {
			clearTimeout(timer);
			log?.removeEventListener('scrollend', over);
			if (going !== trip) return;
			going = 0;
			onscroll();
		};
		const timer = setTimeout(over, LANDING);
		log?.addEventListener('scrollend', over, { once: true });
	}

	/** Which trip to a line the log is on (`goTo`), counted from one. None, at 0. */
	let going = 0;
	let trips = 0;
	/** The longest a trip is taken to last, where the browser does not say when a scroll has ended. */
	const LANDING = 1200;

	/* ── A link to one line (#line-…), as Copy link and the notifications give ── */

	const target = $derived.by(() => {
		const hash = page.url.hash.slice(1);
		if (!hash.startsWith('line-')) return null;
		return (
			store.db.messages.find((m) => m.channel === channel && lineAnchor(m.id) === hash)?.id ?? null
		);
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

	/** Whether the pictures in the tray go with the next line: some are chosen, and not already on their way. */
	const withPictures = $derived(tray.chosen.length > 0 && !tray.sending);
	const canSend = $derived(
		lineOverBy(draft) <= 0 && !tray.reading && (withPictures || !!draft.trim())
	);
	/** Whether the tray can take no more just now: it is full, or what it holds is on its way. */
	const picturesFull = $derived(tray.sending || tray.chosen.length + tray.reading >= LINE_PICTURES);

	function send(event?: SubmitEvent) {
		event?.preventDefault();
		if (!canSend) return;
		if (withPictures) return sendPictures();
		if (!store.say(draft, channel, replyTo)) return;
		draft = '';
		replyTo = null;
	}

	/**
	 * Send what is in the box with the pictures in the tray. The box is free
	 * again at once. The pictures stay in the tray, greyed, while they upload,
	 * and go from it when the line is written.
	 */
	function sendPictures() {
		const [text, parent] = [draft, replyTo];
		void tray.send({ text, parent }, (pictures, warnings, refused) =>
			store.sayWith(text, channel, parent, pictures, warnings, refused)
		);
		draft = '';
		replyTo = null;
	}

	// Pictures that didn't upload stay in the tray, which says why. The words they were to go with
	// come back into the box, ahead of anything typed since, and so does the line they replied to.
	$effect(() => {
		const unsent = tray.unsent;
		if (!unsent) return;
		untrack(() => {
			tray.unsent = null;
			draft = [unsent.text, draft].filter((part) => part.trim()).join('\n');
			replyTo ??= unsent.parent;
		});
	});

	/* ── Choosing pictures: from the button, pasted into the box, or dropped on the chat ── */

	const pictureFiles = (files: FileList | undefined | null) =>
		[...(files ?? [])].filter((file) => file.type.startsWith('image/'));

	function choose(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		input.value = '';
		void tray.add(files);
	}

	function onpaste(event: ClipboardEvent) {
		const files = pictureFiles(event.clipboardData?.files);
		if (!files.length) return;
		event.preventDefault();
		void tray.add(files);
	}

	const hasFiles = (event: DragEvent) =>
		!!store.me && !!event.dataTransfer?.types.includes('Files');

	function ondragover(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dragging = true;
	}

	function ondrop(event: DragEvent) {
		dragging = false;
		if (!hasFiles(event)) return;
		event.preventDefault();
		void tray.add(pictureFiles(event.dataTransfer?.files));
	}

	/* ── Looking at a line's pictures larger ── */

	/** The line whose pictures are open in the viewer, by id, and which of them is looked at. */
	let viewing = $state<string | null>(null);
	let looking = $state<number | null>(null);
	const viewed = $derived(viewing ? (byId.get(viewing)?.pictures ?? []) : []);

	function look(id: string) {
		viewing = id;
		looking = 0;
	}

	/**
	 * Where a picture of the line being looked at stands in the log, for the
	 * viewer to open out of and go back into: its print, or the top of its
	 * pile, which shows only the first. Nowhere, once the line has gone from
	 * the log or been scrolled out of its window.
	 */
	function standing(index: number): Standing | null {
		const line = viewing ? document.getElementById(lineAnchor(viewing)) : null;
		const box = line?.querySelector<HTMLElement>('.print[data-depth="0"] .picture');
		if (!box || !log) return null;
		const [at, within] = [box.getBoundingClientRect(), log.getBoundingClientRect()];
		if (at.bottom < within.top || at.top > within.bottom) return null;
		return { box, same: index === 0 };
	}

	/** The refused lines put back in the box so far, so that the next goes in its order among them. */
	let putBackSoFar: RefusedLine[] = [];

	// Lines the member's server refused, said here: their words come back into the box, ahead of
	// anything typed since, and so does the line they replied to, unless another reply was started since.
	$effect(() => {
		if (!store.shared?.refused.some((line) => line.channel === channel)) return;
		untrack(() => {
			const lines = store.shared?.takeRefused(channel) ?? [];
			({ draft, lines: putBackSoFar } = putBack(draft, lines, putBackSoFar));
			replyTo ??= lines.find((line) => line.parent)?.parent ?? null;
			// The box's edge shows, for a moment, that something came back.
			play(field, [{ borderColor: 'var(--danger)' }, {}], { duration: 900, easing: EASE.soft });
		});
	});

	let log = $state<HTMLElement>();
	/** Whether the reader is at the foot of the log, give or take a line. */
	let atFoot = $state(true);
	/** How many lines have come in while the reader was further up. */
	let unread = $state(0);
	/** The line at the foot of the log when it was last looked at: what comes after it is new. */
	let foot: Mark | null = null;

	/* ── Drawn from the foot ── */

	/**
	 * The line the log is drawn from: the older ones are not drawn yet. Null
	 * once they all are. A full log is four hundred lines, each with its
	 * tools, and drawing them all in one go kept the page from answering, or
	 * from taking in what the servers had sent, for as long as that took:
	 * about half a second in Chromium, measured on 23 December 2026. So the
	 * latest are drawn, which is where the reader is, and the older ones only
	 * as the reader goes back towards them (`topUp`), a batch at a time
	 * (./drawn.ts). They go in above what is drawn, which the log puts up
	 * with already (`follow`). A link to a line not drawn yet has the log
	 * drawn back to it first (`goTo`).
	 */
	let from = $state.raw(untrack(() => fromAtFirst(lines)));
	/** How many of the oldest lines are not drawn. */
	const held = $derived(heldBefore(lines, from));
	const drawn = $derived(held > 0 ? lines.slice(held) : lines);

	/** Draw the next batch of older lines. */
	function earlier() {
		from = fromAfterMore(lines, from);
	}

	/** Whether the button over the oldest line has the keys. */
	const atButton = () => !!log && !!document.activeElement?.closest('.earlier');
	/** Set as that button is pressed, until the lines it asked for are drawn. */
	let pressed = false;

	/**
	 * Draw more when little is left above the window: as the reader scrolls
	 * back, and after each batch until there is enough. Not while the button
	 * has the keys: whoever is on it gets more by pressing it, and it stays
	 * where they are.
	 */
	function topUp() {
		if (log && !atButton() && wantsMore(held, log.scrollTop, log.clientHeight)) earlier();
	}

	/**
	 * The button over the oldest line drawn, for whoever does not scroll:
	 * someone reading with a screen reader, or going by the keys. The lines
	 * go in under it and it stays where it is, so what comes next after it
	 * is the oldest of them. With no more to show the button goes, and the
	 * list takes over from it.
	 */
	async function showEarlier() {
		pressed = true;
		earlier();
		await tick();
		pressed = false;
		if (held <= 0) (log?.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
	}

	/**
	 * The move that brings new lines in, while it plays. It makes the log
	 * taller for a moment, and a scroll then would read as the reader having
	 * left the foot, so where they are is looked at again once it is over.
	 */
	let moving: Animation | undefined;
	/** Scrolled up: the line at the top of the window, and how far down it stood, just before the lines changed. */
	let anchor: { line: Element; top: number } | null = null;

	const footOf = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight;

	function onscroll() {
		topUp();
		if (!log || moving) return;
		atFoot = footOf(log) < 24;
		if (atFoot) unread = 0;
	}

	/** The first line that shows at the top of the window, any of it, and how far down it stands. */
	function topLine(node: HTMLElement): { line: Element; top: number } | null {
		const top = node.getBoundingClientRect().top;
		for (const line of node.firstElementChild?.children ?? []) {
			// Not the button over the oldest: lines drawn later go in under it.
			if (!line.classList.contains('line')) continue;
			const box = line.getBoundingClientRect();
			if (box.bottom > top) return { line, top: box.top - top };
		}
		return null;
	}

	// Taken before the lines change, so that the line being read can be put back where it was.
	$effect.pre(() => {
		void drawn;
		// Not when the button over the oldest line asked for them: that stays put, not the line under it.
		untrack(() => (anchor = log && !atFoot && !pressed ? topLine(log) : null));
	});

	/**
	 * While the reader is at the foot, the log stays there when its window
	 * gets shorter: as the line being replied to opens over the box, or a
	 * phone's keyboard comes up.
	 */
	function keepFoot(node: HTMLElement) {
		const watch = new ResizeObserver(() => {
			if (atFoot && !moving && !going) node.scrollTop = node.scrollHeight;
		});
		watch.observe(node);
		return () => watch.disconnect();
	}

	function toFoot() {
		log?.scrollTo({ top: log.scrollHeight, behavior: still() ? 'auto' : 'smooth' });
	}

	// Read as far as the foot, while the reader is there: lines go on coming in to a tab out of view.
	$effect(() => {
		const last = said.at(-1);
		if (!last || !atFoot || !looked.visible) return;
		untrack(() => talk.saw(channel, last.at));
	});

	/**
	 * Whenever lines arrive: at the foot, the log moves up to make room and
	 * the new lines come in under it; further up, they are only counted.
	 * Someone's own line always takes them to the foot. Lines that go in
	 * above the foot are older ones read late, or drawn late, and are
	 * neither. While the log is on its way to a line (`goTo`) it is left to
	 * that, and what arrives is counted.
	 */
	function follow(node: HTMLElement) {
		// Counted in lines as shown, so a line that joins a stub adds nothing.
		const shown = lines;
		// Older lines drawn late go in above, as older lines read late do.
		void drawn;
		const last = said.at(-1);
		untrack(() => {
			const first = foot === null;
			const added = newAtFoot(shown, foot);
			const mine = !!last && last.by.id === store.me?.id && store.sending(last.id);
			const end = shown.at(-1);
			foot = end ? { key: end.key, at: end.at, id: end.id } : null;
			const kept = anchor;
			anchor = null;
			if (going && !mine) {
				// On its way to a line (`goTo`): where the log stands is that move's to say.
				unread += added;
			} else if (!atFoot && !mine && !first) {
				if (kept?.line.isConnected) {
					const moved =
						kept.line.getBoundingClientRect().top - node.getBoundingClientRect().top - kept.top;
					// Only when it has: setting where a log stands stops a scroll that is under way.
					if (moved) node.scrollTop += moved;
				}
				unread += added;
			} else {
				node.scrollTop = node.scrollHeight;
				atFoot = true;
				unread = 0;
				if (added > 0 && !first) arrive(node, added, mine);
			}
		});
		// Once this is drawn: more, if a window this tall is still left with little above it.
		const next = requestAnimationFrame(topUp);
		return () => cancelAnimationFrame(next);
	}

	/** The log goes up by as much as the new lines take, and they come in with it. */
	function arrive(node: HTMLElement, added: number, mine: boolean) {
		const run = node.firstElementChild;
		const fresh = run ? [...run.children].slice(-added) : [];
		if (!run || !fresh.length) return;
		const up = Math.min(
			fresh.at(-1)!.getBoundingClientRect().bottom - fresh[0].getBoundingClientRect().top,
			node.clientHeight
		);
		if (up <= 0) return;
		const timing = { duration: PANEL, easing: EASE.move };
		const move = play(run, [{ transform: `translateY(${up}px)` }, { transform: 'none' }], timing);
		if (move) {
			moving = move;
			const over = () => {
				if (moving !== move) return;
				moving = undefined;
				onscroll();
			};
			move.finished.then(over, over);
		}
		// Someone else's line fades in a little way under its place. Your own comes up whole, out of the box's edge.
		if (mine) return;
		for (const line of fresh) {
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

	const placeholder = $derived.by(() => {
		const short = compact || display.phone;
		const me = store.me ? who(store.me) : '';
		if (replying) return short ? 'Reply' : `Reply as ${me}`;
		if (channel === MAIN) return short ? 'Say something' : `Say something as ${me}`;
		// Not "say something in Icebreakers", which reads as the place to suggest a question.
		if (channel === 'icebreakers')
			return short ? 'Chat with the group' : `Chat with the group as ${me}`;
		// A phone's box has no width for the room's name, which is over the log.
		if (display.phone) return 'Say something';
		return short ? `Say something in ${where}` : `Say something in ${where} as ${me}`;
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (a picture dragged over the chat can be dropped on it; the button beside the box is the way with keys) -->
<section
	class="channel"
	data-compact={compact || undefined}
	data-dragging={dragging || undefined}
	aria-label={channel === MAIN ? 'Messages' : `Messages in ${where}`}
	style:--room={room.color}
	style:--on-room={room.on}
	{ondragover}
	ondragleave={(event) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dragging = false;
	}}
	{ondrop}
>
	{@render head?.()}
	{#if pinned.length}
		<div class="pins" data-all={allPins || undefined} in:fold out:fold>
			<h3 class="sr-only">Pinned</h3>
			<ul>
				{#each shownPins as { pin, message, inLog } (pin.uri)}
					{const veil = $derived(hidden.veilOf(message))}
					<li class="pin" in:fold out:fold>
						<PinIcon class="pin-icon" />
						{#if veil}
							<span class="pin-go" data-veiled>
								<span class="pin-says">{sayVeiled(veil, 'message')}</span>
							</span>
						{:else if inLog}
							<button class="pin-go" type="button" onclick={() => goTo(message.id)}>
								<span class="pin-who">{who(message.by)}</span>
								<span class="pin-says">{snippet(lineGist(message), 240)}</span>
								<span class="sr-only">. Go to the line</span>
							</button>
						{:else}
							<span class="pin-go" title="Older than the lines the chat shows">
								<span class="pin-who">{who(message.by)}</span>
								<span class="pin-says">{snippet(lineGist(message), 240)}</span>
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
									<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
								</svg>
								<span class="sr-only">
									Unpin the line from {veil ? 'someone hidden' : who(message.by)}
								</span>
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
		<div
			class="lines"
			bind:this={log}
			{onscroll}
			{@attach follow}
			{@attach keepFoot}
			{@attach fades}
		>
			<ol class="run" tabindex="-1">
				{#if held > 0}
					<li class="earlier">
						<button type="button" onclick={showEarlier}>Show earlier lines</button>
					</li>
				{/if}
				{#each drawn as line (line.key)}
					{#if line.kind === 'veil'}
						<li class="line veil" id={lineAnchor(line.ids[0])}>
							<Veiled veil={line.veil} what="message" ids={line.ids} people={line.by.size} />
						</li>
					{:else}
						{const { message, lead } = $derived(line)}
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (a press on a line, where nothing can point, brings up its tools; with keys, Tab reaches them) -->
						<li
							class="line"
							id={lineAnchor(message.id)}
							data-lead={lead || undefined}
							data-reply={message.parent ? true : undefined}
							data-sending={store.sending(message.id) || undefined}
							data-picked={picked === message.id || undefined}
							data-pinned={pinnedIds.has(message.id) || undefined}
							data-target={target === message.id || undefined}
							onclick={(event) => pick(event, message.id)}
						>
							{#if message.parent}
								{@render answers(answered(message.parent))}
							{/if}
							{#if lead}
								<Disc author={message.by} size={compact ? 26 : 30} peek />
							{/if}
							<div class="said">
								{#if lead}<Byline by={message.by} at={message.at} handle />{/if}
								{#if pinnedIds.has(message.id)}<span class="sr-only">Pinned. </span>{/if}
								{#if message.text || !message.pictures?.length}
									<RichText text={message.text} summons />
								{/if}
								{#if message.pictures?.length && store.shared}
									<LinePictures
										{message}
										space={store.shared.pictures}
										{compact}
										onopen={() => look(message.id)}
									/>
								{/if}
								<Reactions
									class="line-reactions"
									on="message"
									id={message.id}
									what="the line from {who(message.by)}"
								/>
							</div>
							{#if !store.sending(message.id)}
								<div class="line-tools">
									<button
										class="reply"
										type="button"
										title="Reply"
										onclick={() => replyToLine(message.id)}
									>
										<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
											<path
												d="M8 4.5 4 8.5l4 4M4.5 8.5H11a4.5 4.5 0 0 1 4.5 4.5v2"
												fill="none"
												stroke="currentColor"
												stroke-width="1.5"
												stroke-linecap="round"
												stroke-linejoin="round"
											/>
										</svg>
										<span class="sr-only">Reply to the line from {who(message.by)}</span>
									</button>
									<ReactButton
										on="message"
										id={message.id}
										what="the line from {who(message.by)}"
									/>
									<ModMenu
										collection={COLLECTIONS.message}
										id={message.id}
										by={message.by}
										what="this line"
										link={lineHref(message.id, channel)}
										pinnable
										remove={message.by.id === store.me?.id
											? () => store.removeLine(message.id)
											: undefined}
									/>
								</div>
							{/if}
						</li>
					{/if}
				{/each}
			</ol>
			{#if !lines.length && store.settled}
				<p class="empty small muted" in:fold>
					{channel === MAIN
						? 'Nothing has been said here yet.'
						: `Nobody has said anything in ${channelName(channel)} yet. What is said here shows in ${room.name}, and in the chat room under its name.`}
				</p>
			{/if}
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
			{#if replying}
				<div class="replying" in:fold out:fold>
					<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
						<path
							d="M8 4.5 4 8.5l4 4M4.5 8.5H11a4.5 4.5 0 0 1 4.5 4.5v2"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
					<span class="replying-what">
						{#if replying.kind === 'missing'}
							Replying to a line that is not here
						{:else if replying.veil}
							Replying to {sayVeiled(replying.veil, 'message').toLowerCase()}
						{:else}
							Replying to <strong>@{who(replying.message.by)}</strong>
							<span class="replying-says">{snippet(lineGist(replying.message), 140)}</span>
						{/if}
					</span>
					<button
						class="replying-off"
						type="button"
						title="Don’t reply"
						onclick={() => {
							replyTo = null;
							field?.focus();
						}}
					>
						<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
							<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
						</svg>
						<span class="sr-only">Don’t reply: say it as a line of its own</span>
					</button>
				</div>
			{/if}
			<PictureTray id="{uid}-tray" {tray} />
			<form onsubmit={send} {onpaste}>
				<label
					class="btn add"
					for="{uid}-file"
					title="Add pictures"
					data-off={picturesFull || undefined}
				>
					<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path
							d="M2.5 3h11v10h-11zM2.5 11l3.5-3.5 2.5 2.5 1.5-1.5 3.5 3.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
							stroke-linejoin="round"
						/>
						<circle cx="10.6" cy="5.9" r="1" fill="currentColor" />
					</svg>
					<span class="sr-only">Add pictures: up to {LINE_PICTURES} go with a line</span>
				</label>
				<input
					id="{uid}-file"
					class="sr-only"
					type="file"
					accept="image/*"
					multiple
					disabled={picturesFull}
					onchange={choose}
				/>
				<label class="sr-only" for="{uid}-draft">Message</label>
				<MentionField
					id="{uid}-draft"
					rows={1}
					limit={LINE}
					limitBytes={LINE_BYTES}
					enterSends
					enterkeyhint="send"
					summons
					focus={compact && !display.phone}
					{first}
					{firstCalled}
					note={whereIs}
					{placeholder}
					oncancel={replyTo ? () => (replyTo = null) : undefined}
					bind:this={box}
					bind:field
					bind:value={draft}
				/>
				{#if !display.phone}
					<EmojiButton {field} onpick={(emoji) => box?.insert(emoji)} />
				{/if}
				<button class="btn" data-kind="primary" type="submit" disabled={!canSend}>Send</button>
			</form>
			{#if !draft.trim()}<AskToTell />{/if}
			{#if !compact}
				<p class="small muted keys">
					Enter sends. Shift and Enter starts a new line. @ mentions someone, @@ calls them to {where},
					and # links to a room, a thread or a poll. Pictures can be pasted in or dropped here.{replying
						? ' Escape stops replying.'
						: ''}
				</p>
			{/if}
		{/if}
	</div>
	{#if store.shared}
		<Viewer
			space={store.shared.pictures}
			photos={viewed}
			label="Picture"
			from={standing}
			bind:index={looking}
		/>
	{/if}
</section>

<!-- Over a reply: whose line it answers and how that starts, as a way up to it. -->
{#snippet answers(to: Answered)}
	{#if to.kind === 'line' && !to.veil && to.inLog}
		<button class="answers" type="button" onclick={() => goTo(to.message.id)}>
			<span class="sr-only">In reply to</span>
			<span class="answers-disc" aria-hidden="true"><Disc author={to.message.by} size={16} /></span>
			<span class="answers-who">@{who(to.message.by)}</span>
			<span class="answers-says">{snippet(lineGist(to.message), 140)}</span>
			<span class="sr-only">. Go to the line</span>
		</button>
	{:else if to.kind === 'line' && !to.veil}
		<span class="answers" title="Older than the lines the chat shows">
			<span class="sr-only">In reply to</span>
			<span class="answers-disc" aria-hidden="true"><Disc author={to.message.by} size={16} /></span>
			<span class="answers-who">@{who(to.message.by)}</span>
			<span class="answers-says">{snippet(lineGist(to.message), 140)}</span>
		</span>
	{:else}
		<span class="answers" data-gone>
			<span class="sr-only">In reply to:</span>
			<span class="answers-says">
				{#if to.kind === 'line' && to.veil}
					{sayVeiled(to.veil, 'message')}
				{:else}
					{store.settled ? 'Line not found' : 'A line'}
				{/if}
			</span>
		</span>
	{/if}
{/snippet}

<style>
	.channel {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		overflow: hidden;
	}

	.pins {
		display: flex;
		flex: none;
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

	.pin-go[data-veiled] {
		color: var(--text-tertiary);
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
		flex: 1 1 0;
		min-height: 0;
	}

	/*
	 * The log keeps the line being read in place itself when lines go in
	 * above it (follow, above), since Safari before 27 doesn't. The browser's
	 * own anchoring is off, so the two never both move it.
	 */
	.lines {
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding: 16px 20px;
		overflow-y: auto;
		overflow-anchor: none;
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

	.empty {
		max-width: 34em;
		padding: 8px 0 4px;
	}

	/* Takes over from the button over the oldest line when that goes: it is not something to press. */
	.run:focus {
		outline: none;
	}

	/* Over the oldest line drawn. Scrolling back seldom reaches it: the lines are drawn before then. */
	.earlier {
		display: flex;
		justify-content: center;
		padding: 0 0 4px;
	}

	.earlier button {
		min-height: 28px;
		padding: 0 10px;
		font: inherit;
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.earlier button:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.line {
		position: relative;
		padding: 0 16px 0 42px;
	}

	.line[data-lead] {
		--disc: 30px;
		--beside: 12px;
		display: grid;
		grid-template-columns: var(--disc) minmax(0, 1fr);
		gap: 0 var(--beside);
		padding: 14px 16px 0 0;
	}

	/*
	 * Over a reply, whose line it answers. A curve comes up from the
	 * reply's face and turns towards it, as a thread is drawn.
	 */
	.answers {
		position: relative;
		display: flex;
		grid-column: 1 / -1;
		justify-self: start;
		align-items: center;
		gap: 6px;
		max-width: calc(100% - var(--disc) - var(--beside) + 6px);
		min-height: 22px;
		margin: 0 0 2px calc(var(--disc) + var(--beside) - 6px);
		padding: 1px 6px;
		font: inherit;
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--text-secondary);
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.answers::before {
		content: '';
		position: absolute;
		top: 50%;
		bottom: -6px;
		left: calc(5px - var(--beside) - var(--disc) / 2);
		width: calc(var(--disc) / 2 + var(--beside) - 6px);
		border-top: 2px solid var(--border-medium);
		border-left: 2px solid var(--border-medium);
		border-top-left-radius: 7px;
		pointer-events: none;
	}

	button.answers {
		cursor: pointer;
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		button.answers:hover {
			color: var(--text-primary);
			background: color-mix(in srgb, var(--room) 10%, transparent);
		}
	}

	.answers-disc {
		display: inline-flex;
		flex: none;
	}

	.answers-who {
		flex: none;
		font-weight: 600;
	}

	.answers-says {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	button.answers .answers-says,
	.answers[title] .answers-says {
		color: var(--text-tertiary);
	}

	@media (hover: hover) {
		button.answers:hover .answers-says {
			color: inherit;
		}
	}

	.answers[data-gone] {
		color: var(--text-tertiary);
	}

	.line.veil {
		padding-top: 12px;
	}

	.said {
		min-width: 0;
	}

	.said :global(.line-reactions) {
		margin: 4px 0 2px;
	}

	/*
	 * A line's tools float over its top right corner while the line is
	 * pointed at or has the focus, or one of them is open. Where nothing
	 * can point, they come up on the line that was last pressed.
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

	/* Over a reply they sit level with its name, clear of what it answers. */
	.line[data-reply] .line-tools {
		top: 24px;
	}

	/* Reply, beside React: drawn as React is. */
	.reply {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 24px;
		padding: 0;
		font: inherit;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.reply:hover,
	.reply:focus-visible {
		color: var(--text-primary);
		background: var(--bg-secondary);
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

	/* One column no wider than the chat, or a long link in the box makes the box as long, and the page with it. */
	.compose {
		display: grid;
		flex: none;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		padding: 14px 20px 16px;
		background: var(--surface-subtle);
		border-top: 1px solid var(--border-subtle);
	}

	.compose:empty {
		display: none;
	}

	/* While a reply is being written: whose line it answers, over the box, and × to say it plainly. */
	.replying {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding-left: 4px;
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	.replying > svg {
		flex: none;
		color: var(--room);
	}

	.replying-what {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.replying-says {
		margin-left: 4px;
		color: var(--text-tertiary);
	}

	.replying-off {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		min-height: 28px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.replying-off:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	form {
		display: flex;
		gap: 8px;
		align-items: end;
	}

	/* Add pictures: a square beside the box, as tall as the box is with one line in it. */
	.add {
		flex: none;
		width: 40px;
		padding: 0;
		color: var(--text-secondary);
	}

	.add[data-off] {
		cursor: default;
		opacity: 0.45;
	}

	/* The button reads as pressed by the keyboard when the hidden input after it has the focus. */
	form:has(input[type='file']:focus-visible) .add {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	/* A file held over the chat: the foot of it says where it will go. */
	.channel[data-dragging] .compose {
		outline: 2px dashed var(--text-accent);
		outline-offset: -4px;
	}

	/*
	 * Its place in the row changes at once. Where less motion is asked for everything has a
	 * transition too short to see (src/app.css), which would leave the box a frame behind the
	 * row's wrapping as the two change on a phone.
	 */
	form > :global(.mention-field) {
		flex: 1;
		min-width: 0;
		transition: none;
	}

	/*
	 * The box grows with what is in it, to so many whole lines, and then scrolls: the lines at
	 * 1.45 of the letters' height, the box's own 8px over or under them, and its two edges. So
	 * a box that has scrolled to its last line shows whole lines and no sliver of the one before.
	 * A browser without `field-sizing` has the box made as tall here (`fit`, above).
	 */
	form :global(textarea) {
		max-height: calc(var(--most-lines, 6) * 1.45em + 8px + 2 * var(--edge));
		field-sizing: content;
		resize: none;
	}

	/* Small, in the chat over a room: less round everything, and the faces smaller. */
	.channel[data-compact] .lines {
		padding: 10px 14px;
	}

	.channel[data-compact] .line {
		padding-left: 36px;
	}

	.channel[data-compact] .line[data-lead] {
		--disc: 26px;
		--beside: 10px;
		padding: 12px 12px 0 0;
	}

	.channel[data-compact] .line[data-reply] .line-tools {
		top: 22px;
	}

	.channel[data-compact] .compose {
		padding: 10px;
	}

	.channel[data-compact] form {
		--most-lines: 4;
	}

	@media (max-width: 760px) {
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

		.reply {
			width: 36px;
			height: 32px;
		}

		.replying-off {
			width: 36px;
			min-height: 36px;
		}

		/* A phone's keyboard has no Shift and Enter to explain. */
		.keys {
			display: none;
		}

		form {
			--most-lines: 5;
		}

		/*
		 * While the box is being written in, or holds anything, it has a row of its own as wide
		 * as the card, and pictures and Send are under it: a long line is a few wide rows, and
		 * not a tall narrow column between two buttons. It goes by the keys and not by how long
		 * the line is, so the box changes shape as it is pressed and not under the words as they
		 * are typed. The two buttons stand where they stood, so a press on one still lands.
		 */
		form:has(:global(textarea:is(:focus, :not(:placeholder-shown)))) {
			flex-wrap: wrap;
		}

		form:has(:global(textarea:is(:focus, :not(:placeholder-shown)))) > :global(.mention-field) {
			flex: 1 0 100%;
			order: -1;
		}

		form:has(:global(textarea:is(:focus, :not(:placeholder-shown)))) > [type='submit'] {
			margin-left: auto;
		}
	}

	/* A phone on its side has little height to give: the box stops growing sooner. */
	@media (max-width: 760px) and (max-height: 480px) {
		form {
			--most-lines: 3;
		}
	}

	/* On the smallest phones a button either side leaves the box a few letters wide: it has a row of its own, over them. */
	@media (max-width: 374px) {
		form {
			flex-wrap: wrap;
		}

		form > :global(.mention-field) {
			flex: 1 0 100%;
			order: -1;
		}

		form > [type='submit'] {
			margin-left: auto;
		}
	}
</style>
