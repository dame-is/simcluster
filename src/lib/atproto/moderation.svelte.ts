/**
 * Acting for the group: what an admin or moderator does from the back room
 * (src/routes/backroom) or a room's menu, and what any member does when
 * they report something. The words and the checks are in ./moderation.ts.
 *
 * A report is the member's own request, with service auth (./host.ts).
 * Everything else is the group's, and goes through a session for the group's
 * own account, which the admin or moderator makes by signing in as the group
 * (`account.signInAsGroup`). The group's host checks every one against the
 * roles of whoever made that session: `powers` only decides what is shown.
 */

import { store } from '#lib/data/store.svelte.ts';
import { waitingReports } from '#lib/moderation/waiting.svelte.ts';
import { photos } from '#lib/photos/photos.svelte.ts';
import { push } from '#lib/push/push.svelte.ts';
import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
import { redthat } from '#lib/redthat/redthat.svelte.ts';
import {
	pinnedUntil,
	pinnedWhere,
	pinOnOf,
	pinsOf,
	readPinFor,
	untilOf,
	type PinFor
} from '#lib/talk/pins.ts';
import { account } from './account.svelte.ts';
import { GROUP, LABEL, MEMBERS_SPACE, MEMBERSHIP, MOD_METHODS, ROOMS_SPACE } from './config.ts';
import { group } from './group.svelte.ts';
import { asPerson } from './host.ts';
import {
	aboutOf,
	gistOf,
	hidesIn,
	mayLabel,
	moderates,
	powersOf,
	readHistory,
	readSubjects,
	type Hidden,
	type ModEvent,
	type ReasonType,
	type Subject
} from './moderation.ts';
import { labelRecord, PIN } from './labels.ts';
import { reachesSpace } from './scope.ts';
import { tid } from './tid.ts';
import { missingScope, notAllowed, own, refusalOf } from './xrpc.ts';

/**
 * Set while this tab is away signing in as the group to do something in the
 * rooms: what to do, to what, and until when it is still wanted.
 */
const AFTER = 'simcluster:as-group-after';
const AFTER_MS = 15 * 60_000;

type After =
	| { act: 'hide'; uri: string }
	| { act: 'pin'; uri: string; for: PinFor }
	| { act: 'unpin'; uri: string };

/** The rooms that keep what is written in them in a space of their own, and what a line calls each. */
const POOLS = { redthat, photos, rainshare };
const CALLED = {
	redthat: 'the community',
	photos: 'Photos',
	rainshare: 'the Rainshare board'
} as const;

/** The room of those that something is in, by its address, or null for the rest. */
function poolOf(uri: string) {
	const about = aboutOf(uri);
	return about.kind === 'pool' ? about.room : null;
}

/** Where something is hidden from or shown in, for a line that says so. */
function whereOf(uri: string): string {
	const room = poolOf(uri);
	return room ? CALLED[room] : 'the rooms';
}

/**
 * Where a label goes: the space it is written in, and what holds that
 * space's records here, which shows the label at once. That is the rooms, or
 * the space of the room it is in (./pool.svelte.ts), by the URI of what it
 * labels. Null while that isn't open.
 */
type Holder = {
	space: string;
	keeper: {
		asGroup(
			rkey: string,
			record: Record<string, unknown> | null,
			send: () => Promise<unknown>
		): Promise<void>;
	};
};

function holderFor(uri: string): Holder | null {
	const room = poolOf(uri);
	const keeper = room ? POOLS[room].space : store.shared;
	return keeper ? { space: hidesIn(uri) ?? ROOMS_SPACE, keeper } : null;
}

/** Something to report: an account's DID or a record's URI, and how to name it in the form. */
export type Reporting = { subject: string; cid?: string; what: string; by?: string };

/** Words for a refusal from the group's host, acting for the group or reporting. */
function sayWhy(e: unknown, asGroup = true): string {
	const { error, status } = refusalOf(e);
	if (error === 'InvalidSubject') return 'That isn’t in this group.';
	if (error === 'SubjectNotFound') return 'Nobody has reported that.';
	if (error === 'RecordNotFound') return 'That is already gone.';
	if (status === 429)
		return 'The group’s host says that is a lot at once. Wait a little and try again.';
	if (missingScope(error) || status === 401) {
		return asGroup
			? 'Your sign-in as the group doesn’t allow that. Sign in as the group again to ask for it.'
			: 'Your sign-in doesn’t allow that yet. Sign out and in again to grant it.';
	}
	if (notAllowed(error) || status === 403) return 'Your roles in the group don’t let you do that.';
	if (status !== undefined && status >= 500)
		return 'The group’s host did not answer. Try again in a moment.';
	return 'That didn’t work. Try again in a moment.';
}

function readAfter(): After | null {
	try {
		const raw: unknown = JSON.parse(sessionStorage.getItem(AFTER) ?? 'null');
		const { act, uri, until, for: span } = (raw ?? {}) as Record<string, unknown>;
		if (typeof uri !== 'string' || typeof until !== 'number' || until <= Date.now()) return null;
		if (act === 'hide' || act === 'unpin') return { act, uri };
		const choice = act === 'pin' ? readPinFor(span) : null;
		return choice ? { act: 'pin', uri, for: choice } : null;
	} catch {
		return null;
	}
}

function writeAfter(after: After | null) {
	try {
		if (after)
			sessionStorage.setItem(AFTER, JSON.stringify({ ...after, until: Date.now() + AFTER_MS }));
		else sessionStorage.removeItem(AFTER);
	} catch {
		// Then it is pressed again on coming back.
	}
}

class Moderation {
	/** What the person's roles let them do for the group, as the host says. */
	powers = $derived(powersOf(group.standing));
	/** Whether they may do anything for the group: who the back room is for. */
	moderates = $derived(moderates(this.powers));
	/** A pin is a label in the rooms, so the host allows it to whoever it lets hide things. */
	canPin = $derived(this.powers.hide);

	/** Whether to offer to hide this: it is somewhere the site can, and their roles let them there. */
	canHide(uri: string): boolean {
		const space = hidesIn(uri);
		return space !== null && mayLabel(group.standing, space);
	}

	/**
	 * Whether they are signed in as the group in a way that lets the site
	 * hide or pin this. A sign-in from before the site asked for labels in
	 * the space it is in doesn't, and they sign in as the group again for it.
	 * One whose permissions haven't been read yet is taken to.
	 */
	readyFor(uri: string): boolean {
		if (!this.asGroup) return false;
		const type = (hidesIn(uri) ?? ROOMS_SPACE).split('/')[2];
		return !account.groupScope || reachesSpace(account.groupScope, type);
	}

	busy = $state(false);
	error = $state<string | null>(null);
	/** What was done last, in a line, and how to take it back when it can be. */
	done = $state.raw<{ text: string; undo?: () => void } | null>(null);
	#doneTimer: ReturnType<typeof setTimeout> | undefined;

	reporting = $state.raw<Reporting | null>(null);

	/** The queue, as last read: open or resolved. Null until read. */
	queue = $state.raw<Subject[] | null>(null);
	queueStatus = $state<'open' | 'resolved'>('open');
	queueMore = $state<string | null>(null);
	queueLoading = $state(false);
	queueError = $state<string | null>(null);
	/** Counts the reads of the queue: only what the latest one says is shown. */
	#queueRead = 0;

	get asGroup(): boolean {
		return account.groupSession !== null;
	}

	#say(text: string, undo?: () => void) {
		clearTimeout(this.#doneTimer);
		this.done = { text, undo };
		this.#doneTimer = setTimeout(() => (this.done = null), 8_000);
	}

	dismiss() {
		clearTimeout(this.#doneTimer);
		this.done = null;
		this.error = null;
	}

	async #forGroup<T>(work: (session: NonNullable<typeof account.groupSession>) => Promise<T>) {
		const session = account.groupSession;
		if (!session) {
			this.error = 'Sign in as the group first.';
			return null;
		}
		this.busy = true;
		this.error = null;
		try {
			return await work(session);
		} catch (e) {
			console.warn('Moderation', e);
			this.error = sayWhy(e);
			return null;
		} finally {
			this.busy = false;
		}
	}

	/* ── Hiding ── */

	/**
	 * Hide something in the rooms, for everyone: a `!hide` label from the
	 * group. It goes at once, and comes back if the group's host refuses.
	 * Someone not signed in as the group, or from before the site asked for
	 * this (`readyFor`), is sent to sign in first, and it is hidden once they
	 * are back.
	 */
	async hide(uri: string, cid?: string): Promise<boolean> {
		if (!this.readyFor(uri)) {
			writeAfter({ act: 'hide', uri });
			await account.signInAsGroup();
			return false;
		}
		return this.#hideNow(uri, cid);
	}

	async #hideNow(uri: string, cid?: string): Promise<boolean> {
		const holder = holderFor(uri);
		if (!holder) return false;
		const now = Date.now();
		const rkey = tid(now);
		const record = labelRecord(uri, '!hide', now, cid);
		const ok = await this.#forGroup((session) =>
			this.#label(holder, session, rkey, record).then(() => true)
		);
		if (ok) {
			this.#say(`Hidden from ${whereOf(uri)}, for everyone.`, async () => {
				if (await this.#unlabel([rkey], holder)) this.#say('Shown again.');
			});
		}
		return !!ok;
	}

	/** Show something hidden again: every label that hides it comes off. */
	async unhide(hidden: Hidden): Promise<boolean> {
		const ok = await this.#unlabel(
			hidden.labels.map((label) => label.rkey),
			holderFor(hidden.uri)
		);
		if (ok) this.#say(`Shown in ${whereOf(hidden.uri)} again.`);
		return ok;
	}

	async #unlabel(rkeys: readonly string[], holder: Holder | null): Promise<boolean> {
		if (!holder) return false;
		const ok = await this.#forGroup(async (session) => {
			for (const rkey of rkeys) await this.#label(holder, session, rkey, null);
			return true;
		});
		if (ok) this.done = null;
		return !!ok;
	}

	/** Write one of the group's labels in a space (`record`), or delete it (null), shown at once. */
	#label(
		{ space, keeper }: Holder,
		session: NonNullable<typeof account.groupSession>,
		rkey: string,
		record: Record<string, unknown> | null
	) {
		return keeper.asGroup(rkey, record, () =>
			record
				? own(session, 'com.atproto.space.createRecord', {
						body: { space, repo: GROUP.did, collection: LABEL, rkey, record }
					})
				: own(session, 'com.atproto.space.deleteRecord', {
						body: { space, repo: GROUP.did, collection: LABEL, rkey }
					})
		);
	}

	/* ── Pinning ── */

	/**
	 * Pin a line in the chat, a thread, a reply to a thread, or a poll, for
	 * everyone: a `pin` label from the group, which comes down by itself at
	 * the time chosen, if one was. Pinning something already pinned sets how
	 * long it stays: the new label goes up and the old ones come down. Signing
	 * in first goes as for Hide.
	 */
	async pin(uri: string, choice: PinFor): Promise<boolean> {
		if (!this.asGroup) {
			writeAfter({ act: 'pin', uri, for: choice });
			await account.signInAsGroup();
			return false;
		}
		const shared = store.shared;
		const holder = holderFor(uri);
		const on = pinOnOf(uri);
		if (!shared || !holder || !on) return false;
		const now = Date.now();
		const until = untilOf(choice, now);
		if (until !== null && !(until > now)) {
			this.error = 'That time has already gone. Choose a later one.';
			return false;
		}
		const earlier = pinsOf(shared.labels).find((pin) => pin.uri === uri);
		const rkey = tid(now);
		const record = labelRecord(uri, PIN, now, undefined, until);
		const ok = await this.#forGroup(async (session) => {
			await this.#label(holder, session, rkey, record);
			for (const old of earlier?.rkeys ?? []) await this.#label(holder, session, old, null);
			return true;
		});
		if (ok) {
			const text = `${earlier ? 'Now pinned' : 'Pinned'} ${pinnedWhere(on)} ${pinnedUntil(until, now)}.`;
			// A first pin can be taken back. A change to how long it stays is changed again from the menu.
			this.#say(
				text,
				earlier
					? undefined
					: async () => {
							if (await this.#unlabel([rkey], holder)) this.#say('Unpinned.');
						}
			);
		}
		return !!ok;
	}

	async unpin(uri: string): Promise<boolean> {
		if (!this.asGroup) {
			writeAfter({ act: 'unpin', uri });
			await account.signInAsGroup();
			return false;
		}
		const pin = pinsOf(store.shared?.labels ?? []).find((p) => p.uri === uri);
		if (!pin) return true;
		const ok = await this.#unlabel(pin.rkeys, holderFor(uri));
		if (ok) {
			const until = pin.until;
			this.#say('Unpinned.', async () => {
				await this.pin(uri, until === null ? { kind: 'open' } : { kind: 'until', at: until });
			});
		}
		return ok;
	}

	/**
	 * Back from signing in as the group to hide, pin or unpin something: do
	 * it now, once the rooms, or the room it is in, are open and still have
	 * it. Called whenever either changes.
	 */
	finishAsGroup() {
		if (!this.asGroup) return;
		const after = readAfter();
		// Something in a space of its own waits for that to be open, in its room.
		const room = after && poolOf(after.uri);
		const there = room ? POOLS[room].space : store.shared;
		if (there?.status !== 'live') return;
		writeAfter(null);
		if (!after || !there.peek(after.uri)) return;
		// They have only just signed in for it, so they aren't sent again whatever that came to.
		if (after.act === 'hide') void this.#hideNow(after.uri);
		else if (after.act === 'pin') void this.pin(after.uri, after.for);
		else void this.unpin(after.uri);
	}

	/* ── Members ── */

	/**
	 * Put a member out of the group: the group's side of their membership is
	 * deleted, and the host takes them out of every space's writer set, so
	 * what they wrote leaves the rooms with them.
	 */
	async eject(did: string): Promise<boolean> {
		const ok = await this.#forGroup((session) =>
			own(session, 'com.atproto.space.deleteRecord', {
				body: { space: MEMBERS_SPACE, repo: GROUP.did, collection: MEMBERSHIP, rkey: did }
			}).then(() => true)
		);
		if (ok) {
			this.#say('Put out of the group.');
			void group.loadMembers();
		}
		return !!ok;
	}

	/* ── The queue ── */

	/** Read the queue: open reports, or resolved ones. With `more`, the next page after what is shown. */
	async loadQueue(status: 'open' | 'resolved' = this.queueStatus, more = false) {
		const session = account.groupSession;
		if (!session || (this.queueLoading && status === this.queueStatus)) return;
		const read = ++this.#queueRead;
		if (status !== this.queueStatus) {
			this.queueStatus = status;
			this.queue = null;
			this.queueMore = null;
		}
		this.queueLoading = true;
		this.queueError = null;
		try {
			const answer = await own(session, MOD_METHODS.querySubjects, {
				query: {
					status,
					sort: status === 'open' ? 'oldest' : 'updated',
					limit: 50,
					cursor: more ? (this.queueMore ?? undefined) : undefined
				}
			});
			if (read !== this.#queueRead) return;
			const { subjects, cursor } = readSubjects(answer);
			this.queue = more && this.queue ? [...this.queue, ...subjects] : subjects;
			this.queueMore = cursor ?? null;
		} catch (e) {
			console.warn('Moderation queue', e);
			if (read === this.#queueRead) this.queueError = sayWhy(e);
		} finally {
			if (read === this.#queueRead) this.queueLoading = false;
		}
	}

	async setStatus(subject: Subject, status: 'open' | 'resolved', note?: string) {
		const written = note?.trim();
		const ok = await this.#forGroup((session) =>
			own(session, MOD_METHODS.updateSubject, {
				body: {
					subject: subject.subject,
					...(subject.cid ? { cid: subject.cid } : {}),
					status,
					...(written ? { note: written } : {})
				}
			}).then(() => true)
		);
		if (ok) {
			// It leaves the list it was in, for the other one.
			this.queue = this.queue?.filter((s) => s.subject !== subject.subject) ?? null;
			void waitingReports.read();
			this.#say(status === 'resolved' ? 'Resolved.' : 'Opened again.');
		}
		return !!ok;
	}

	async addNote(subject: Subject, note: string) {
		const written = note.trim();
		if (!written) return false;
		const ok = await this.#forGroup((session) =>
			own(session, MOD_METHODS.updateSubject, {
				body: {
					subject: subject.subject,
					...(subject.cid ? { cid: subject.cid } : {}),
					note: written
				}
			}).then(() => true)
		);
		if (ok) this.#say('Note added.');
		return !!ok;
	}

	/** What was done about a subject, newest first. */
	async history(subject: Subject): Promise<ModEvent[] | null> {
		return this.#forGroup(async (session) => {
			const answer = await own(session, MOD_METHODS.querySubjectHistory, {
				query: {
					subject: subject.subject,
					...(subject.cid ? { cid: subject.cid } : {}),
					sort: 'newest',
					limit: 100
				}
			});
			return readHistory(answer).events;
		});
	}

	/* ── Reporting, as a member ── */

	report(what: Reporting) {
		this.reporting = what;
	}

	/**
	 * Send a report to the group's moderators, as the member. Their name goes
	 * with it to the group's host, which may keep it from the moderators. Once
	 * the host has it, the moderators who asked are told that there is one
	 * (docs/push.md, "Reports").
	 */
	async submitReport(
		what: Reporting,
		reasonType: ReasonType,
		reason: string,
		rule?: string
	): Promise<string | null> {
		const session = account.session;
		if (!session) return 'Sign in first.';
		const written = reason.trim().slice(0, 2000);
		try {
			await asPerson(session, MOD_METHODS.submitReport, {
				body: {
					group: GROUP.did,
					subject: what.subject,
					reasonType,
					...(what.cid ? { cid: what.cid } : {}),
					...(written ? { reason: written } : {}),
					...(rule ? { rule } : {})
				}
			});
			const valid = store.shared?.peek(what.subject);
			const href = valid ? gistOf(valid).href : null;
			void push
				.relayReport({ subject: what.subject, href })
				.catch((e) => console.warn('Report', e));
			return null;
		} catch (e) {
			console.warn('Report', e);
			return sayWhy(e, false);
		}
	}

	/**
	 * Forget what was read for the group, as the person signs out or stops
	 * acting as the group. What went wrong stays said: it may be why.
	 */
	forget() {
		clearTimeout(this.#doneTimer);
		this.#queueRead += 1;
		this.queueLoading = false;
		this.queue = null;
		this.queueMore = null;
		this.queueError = null;
		this.done = null;
	}
}

export const moderation = new Moderation();
