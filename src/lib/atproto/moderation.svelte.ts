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
 * - Everything else is the group's: hiding and showing things in the rooms
 *   (writing and deleting the group's label records in the rooms space),
 *   putting a member out (deleting the group's membership record), and the
 *   queue of reports. Those go through a session for the group's own
 *   account, which the admin or moderator makes by signing in as the group
 *   (`account.signInAsGroup`). The group's host checks every one against
 *   the roles of whoever made that session.
 *
 * The page decides what to offer from what the host says the person may do
 * (`powers`). That only decides what is shown: the host is what allows it.
 */

import { store } from '#lib/data/store.svelte.ts';
import { account } from './account.svelte.ts';
import { GROUP, LABEL, MEMBERS_SPACE, MEMBERSHIP, MOD_METHODS, ROOMS_SPACE } from './config.ts';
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
import { labelRecord } from './labels.ts';
import { tid } from './tid.ts';
import { missingScope, notAllowed, own, refusalOf } from './xrpc.ts';

/** Set while this tab is away signing in as the group to hide something: what, and until when. */
const HIDE_AFTER = 'simcluster:hide-after';
const HIDE_AFTER_MS = 15 * 60_000;

/** Something to report: an account's DID or a record's URI, and how to name it in the form. */
export type Reporting = { subject: string; cid?: string; what: string; by?: string };

/** Words for a refusal from the group's host, acting for the group or reporting. */
export function sayWhy(e: unknown, asGroup = true): string {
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

function readHideAfter(): string | null {
	try {
		const raw: unknown = JSON.parse(sessionStorage.getItem(HIDE_AFTER) ?? 'null');
		const { uri, until } = (raw ?? {}) as { uri?: unknown; until?: unknown };
		return typeof uri === 'string' && typeof until === 'number' && until > Date.now() ? uri : null;
	} catch {
		return null;
	}
}

function writeHideAfter(uri: string | null) {
	try {
		if (uri)
			sessionStorage.setItem(
				HIDE_AFTER,
				JSON.stringify({ uri, until: Date.now() + HIDE_AFTER_MS })
			);
		else sessionStorage.removeItem(HIDE_AFTER);
	} catch {
		// Then it is pressed again on coming back.
	}
}

class Moderation {
	/** What the person's roles let them do for the group, as the host says. */
	powers = $derived(powersOf(group.standing));
	/** Whether they may do anything for the group: who the back room is for. */
	moderates = $derived(moderates(this.powers));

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
			writeHideAfter(uri);
			await account.signInAsGroup();
			return false;
		}
		const shared = store.shared;
		if (!shared) return false;
		const now = Date.now();
		const rkey = tid(now);
		const record = labelRecord(uri, '!hide', now, cid);
		const ok = await this.#forGroup((session) =>
			shared
				.asGroup(rkey, record, () =>
					own(session, 'com.atproto.space.createRecord', {
						body: { space: ROOMS_SPACE, repo: GROUP.did, collection: LABEL, rkey, record }
					})
				)
				.then(() => true)
		);
		if (ok) {
			this.#say('Hidden from the rooms, for everyone.', async () => {
				if (await this.#unlabel([rkey])) this.#say('Shown again.');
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

	async #unlabel(rkeys: readonly string[]): Promise<boolean> {
		const shared = store.shared;
		if (!shared) return false;
		const ok = await this.#forGroup(async (session) => {
			for (const rkey of rkeys) {
				await shared.asGroup(rkey, null, () =>
					own(session, 'com.atproto.space.deleteRecord', {
						body: { space: ROOMS_SPACE, repo: GROUP.did, collection: LABEL, rkey }
					})
				);
			}
			return true;
		});
		if (ok) this.done = null;
		return !!ok;
	}

	/**
	 * Back from signing in as the group to hide something: hide it now, once
	 * the rooms are open and still have it. Called whenever either changes.
	 */
	finishHiding() {
		if (!this.asGroup || store.shared?.status !== 'live') return;
		const uri = readHideAfter();
		writeHideAfter(null);
		if (uri && store.shared.peek(uri)) void this.hide(uri);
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
		if (!session || this.queueLoading) return;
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
			if (status !== this.queueStatus) return;
			const { subjects, cursor } = readSubjects(answer);
			this.queue = more && this.queue ? [...this.queue, ...subjects] : subjects;
			this.queueMore = cursor ?? null;
		} catch (e) {
			console.warn('Moderation queue', e);
			this.queueError = sayWhy(e);
		} finally {
			this.queueLoading = false;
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
		this.queue = null;
		this.queueMore = null;
		this.queueError = null;
		this.done = null;
	}
}

export const moderation = new Moderation();
