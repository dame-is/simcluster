/**
 * Acting for the group: what an admin or moderator does from the back room
 * (src/routes/backroom) or a room's menu, and what any member does when
 * they report something. The words and the checks are in ./moderation.ts.
 *
 * Two kinds of request, as Atmosphere Groups has it:
 *
 * - A report is the member's own: service auth from their own server, for
 *   one method at the group's host, under the participation set every
 *   sign-in already asks for (src/lib/atproto/host.ts).
 * - Everything else is the group's: hiding and showing things in the rooms,
 *   and pinning and unpinning them (writing and deleting the group's label
 *   records in the rooms space), putting a member out (deleting the group's
 *   membership record), and the queue of reports. Those go through a session for the group's own
 *   account, which the admin or moderator makes by signing in as the group
 *   (`account.signInAsGroup`). The group's host checks every one against
 *   the roles of whoever made that session.
 *
 * The page decides what to offer from what the host says the person may do
 * (`powers`). That only decides what is shown: the host is what allows it.
 */

import { store } from '#lib/data/store.svelte.ts';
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
import {
	GROUP,
	LABEL,
	MEMBERS_SPACE,
	MEMBERSHIP,
	MOD_METHODS,
	REDTHAT,
	ROOMS_SPACE
} from './config.ts';
import { group } from './group.svelte.ts';
import { asPerson } from './host.ts';
import {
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
import { tid } from './tid.ts';
import { missingScope, notAllowed, own, refusalOf } from './xrpc.ts';

/**
 * Set while this tab is away signing in as the group to do something in the
 * rooms: what to do, to what, and until when it is still wanted.
 */
const AFTER = 'simcluster:as-group-after';
const AFTER_MS = 15 * 60_000;

/** What to do once back from signing in as the group. */
type After =
	| { act: 'hide'; uri: string }
	| { act: 'pin'; uri: string; for: PinFor }
	| { act: 'unpin'; uri: string };

/**
 * Where a label goes: the space it is written in, and what holds that
 * space's records here, which shows the label at once. The rooms, or the
 * group's redth.at community (src/lib/redthat/), by the URI of what it labels.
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

/** Whether a URI is of something in the group's redth.at community rather than the rooms. */
const inRedthat = (uri: string) => uri.startsWith(`${REDTHAT.space}/`);

function holderFor(uri: string): Holder | null {
	if (inRedthat(uri)) {
		const space = redthat.space;
		return space ? { space: REDTHAT.space, keeper: space } : null;
	}
	const shared = store.shared;
	return shared ? { space: ROOMS_SPACE, keeper: shared } : null;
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
	/**
	 * Whether they may pin things in the rooms. A pin is a label in the rooms
	 * as hiding is, so the host allows it to whoever it lets hide things.
	 */
	canPin = $derived(this.powers.hide);

	/** True while a request for the group is on its way. */
	busy = $state(false);
	/** What went wrong last, in words. */
	error = $state<string | null>(null);
	/** What was done last, in a line, and how to take it back when it can be. */
	done = $state.raw<{ text: string; undo?: () => void } | null>(null);
	#doneTimer: ReturnType<typeof setTimeout> | undefined;

	/** What the report form is open for, if it is. */
	reporting = $state.raw<Reporting | null>(null);

	/** The queue, as last read: open or resolved. Null until read. */
	queue = $state.raw<Subject[] | null>(null);
	queueStatus = $state<'open' | 'resolved'>('open');
	queueMore = $state<string | null>(null);
	queueLoading = $state(false);
	queueError = $state<string | null>(null);
	/** Counts the reads of the queue: only what the latest one says is shown. */
	#queueRead = 0;

	/** Whether this browser is signed in as the group, for the person signed in. */
	get asGroup(): boolean {
		return account.groupSession !== null;
	}

	/** Say what was done, for a few seconds, with a way to take it back. */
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

	/** Run a request for the group, with the busy flag and words for a refusal. */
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
	 * Signed in as the group or not, this is where a room's Hide goes: if
	 * not, they are sent to sign in as the group, and it is hidden once
	 * they are back.
	 */
	async hide(uri: string, cid?: string): Promise<boolean> {
		if (!this.asGroup) {
			writeAfter({ act: 'hide', uri });
			await account.signInAsGroup();
			return false;
		}
		const holder = holderFor(uri);
		if (!holder) return false;
		const now = Date.now();
		const rkey = tid(now);
		const record = labelRecord(uri, '!hide', now, cid);
		const ok = await this.#forGroup((session) =>
			this.#label(holder, session, rkey, record).then(() => true)
		);
		if (ok) {
			const where = inRedthat(uri) ? 'the community' : 'the rooms';
			this.#say(`Hidden from ${where}, for everyone.`, async () => {
				if (await this.#unlabel([rkey], holder)) this.#say('Shown again.');
			});
		}
		return !!ok;
	}

	/** Show something hidden again: every label that hides it comes off. */
	async unhide(hidden: Hidden): Promise<boolean> {
		const ok = await this.#unlabel(hidden.labels.map((label) => label.rkey));
		if (ok) this.#say('Shown in the rooms again.');
		return ok;
	}

	async #unlabel(rkeys: readonly string[], holder = holderFor(ROOMS_SPACE)): Promise<boolean> {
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
	 * long it stays: the new label goes up and the old ones come down. As
	 * with Hide, someone not signed in as the group is sent to sign in first,
	 * and it is pinned once they are back.
	 */
	async pin(uri: string, choice: PinFor): Promise<boolean> {
		if (!this.asGroup) {
			writeAfter({ act: 'pin', uri, for: choice });
			await account.signInAsGroup();
			return false;
		}
		const shared = store.shared;
		const holder = holderFor(ROOMS_SPACE);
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
							if (await this.#unlabel([rkey])) this.#say('Unpinned.');
						}
			);
		}
		return !!ok;
	}

	/** Take a pin down, for everyone: every label that pins it is deleted. */
	async unpin(uri: string): Promise<boolean> {
		if (!this.asGroup) {
			writeAfter({ act: 'unpin', uri });
			await account.signInAsGroup();
			return false;
		}
		const pin = pinsOf(store.shared?.labels ?? []).find((p) => p.uri === uri);
		if (!pin) return true;
		const ok = await this.#unlabel(pin.rkeys);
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
	 * it now, once the rooms are open and still have it. Called whenever
	 * either changes.
	 */
	finishAsGroup() {
		if (!this.asGroup) return;
		const after = readAfter();
		// Something in the redth.at community waits for the community to be open, in its room.
		if (after?.act === 'hide' && inRedthat(after.uri)) {
			const space = redthat.space;
			if (space?.status !== 'live') return;
			writeAfter(null);
			const there = space.community;
			const gone = ![...there.posts, ...[...there.comments.values()].flat()].some(
				(item) => item.uri === after.uri
			);
			if (!gone) void this.hide(after.uri);
			return;
		}
		if (store.shared?.status !== 'live') return;
		writeAfter(null);
		if (!after || !store.shared.peek(after.uri)) return;
		if (after.act === 'hide') void this.hide(after.uri);
		else if (after.act === 'pin') void this.pin(after.uri, after.for);
		else void this.unpin(after.uri);
	}

	/* ── Members ── */

	/**
	 * Put a member out of the group: the group's side of their membership is
	 * deleted, and the host takes them out of every space's writer set, so
	 * what they wrote leaves the rooms with them. Only an invitation brings
	 * them back.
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

	/** Resolve a subject or open it again, with a note for the other moderators if there is one. */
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
			this.#say(status === 'resolved' ? 'Resolved.' : 'Opened again.');
		}
		return !!ok;
	}

	/** Add a note to a subject, for the other moderators, without changing where it stands. */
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

	/** Open the report form for something. */
	report(what: Reporting) {
		this.reporting = what;
	}

	/**
	 * Send a report to the group's moderators, as the member: why, and a
	 * line more if they wrote one, and for a broken rule, the rule's record
	 * when the host gave it. Their name goes with it to the group's host,
	 * which may keep it from the moderators.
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
