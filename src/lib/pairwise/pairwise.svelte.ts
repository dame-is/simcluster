/**
 * The Pairwise room, as this page has it: what Pairwise last said, and what
 * the person is doing about it. Nothing is asked until the room is opened, or
 * until they have allowed it (`account.pairwise`): each asking takes a token
 * from their own server, and tells Pairwise who they are.
 *
 * What they write for their note is kept in this tab as it is typed, so going
 * to their server to allow Pairwise doesn't lose it. If they went there from
 * Join, they are joined when they come back.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { refusalOf } from '#lib/atproto/xrpc.ts';
import { cleanText } from '#lib/data/text.ts';
import { askPairwise, notAllowedToAsk, ownServerFailed, type Method } from './call.ts';
import { MODES, modesProblem, noteProblem, refused, type Mode, type View } from './room.ts';

const DRAFT = 'simcluster:pairwise-draft';
/** How long after going to allow it they can come back and still be joined. */
const JOINING_MS = 15 * 60_000;

type Draft = {
	/** Whose it is: a tab can be signed in as someone else by the time it is read. */
	did: string;
	note: string;
	modes: Mode[];
	/** When they pressed Join and were sent to allow it, or null. */
	joining: number | null;
};

function readDraft(did: string): Draft | null {
	try {
		const raw: unknown = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null');
		if (!raw || typeof raw !== 'object') return null;
		const { did: whose, note, modes, joining } = raw as Record<string, unknown>;
		if (whose !== did || typeof note !== 'string') return null;
		return {
			did,
			note,
			modes: MODES.map(({ id }) => id).filter((id) => Array.isArray(modes) && modes.includes(id)),
			joining: typeof joining === 'number' ? joining : null
		};
	} catch {
		return null;
	}
}

function writeDraft(draft: Draft | null) {
	try {
		if (draft) sessionStorage.setItem(DRAFT, JSON.stringify(draft));
		else sessionStorage.removeItem(DRAFT);
	} catch {
		// Private browsing, say: it lasts as long as the page.
	}
}

export type Doing = Exclude<Method, 'getRoom'>;

class Pairwise {
	view = $state.raw<View | null>(null);
	/** What is being done just now, for the button that does it. */
	doing = $state<Doing | null>(null);
	/** What went wrong with the last thing they did, in words for them. */
	problem = $state<string | null>(null);
	/** Set when the room couldn't be read at all: `shut` when Pairwise has no circle for the group yet. */
	failed = $state<'shut' | 'error' | null>(null);

	note = $state('');
	modes = $state<Mode[]>(['text']);

	/** Whose room this is. */
	#did: string | null = null;
	/** When it was last read, so that coming back to the tab reads it again only if it has been a while. */
	#readAt = 0;
	#reading = false;
	/** Counts what they did, so that a reading begun before it isn't shown after it. */
	#acts = 0;

	/** Start again for whoever is signed in now: nobody sees what was somebody else's. */
	#become(did: string | null) {
		if (this.#did === did) return;
		this.#did = did;
		this.view = null;
		this.doing = null;
		this.problem = null;
		this.failed = null;
		this.#readAt = 0;
		this.#reading = false;
		const draft = did ? readDraft(did) : null;
		this.note = draft?.note ?? '';
		this.modes = draft?.modes.length ? draft.modes : ['text'];
	}

	/** The room is on the page, or there is reason to look again. `old` is how old what it has may be. */
	async open(old = 0) {
		const { session, did } = account;
		this.#become(did);
		if (!session || !did) return;
		if (account.pairwise === 'no') {
			// Back from their server without it: nobody is joined later by surprise.
			if (!account.busy && readDraft(did)?.joining) this.save();
			return;
		}
		if (this.#reading || this.doing || Date.now() - this.#readAt < old) return;
		this.#reading = true;
		const acts = this.#acts;
		try {
			const view = await askPairwise(session, 'getRoom');
			if (this.#did !== did || this.#acts !== acts) return;
			this.#take(view);
		} catch (e) {
			if (this.#did !== did) return;
			if (notAllowedToAsk(e)) {
				account.cannotPairwise();
				return;
			}
			console.warn('Pairwise', e);
			// What is on the page stays there: only a room with nothing in it has to say why.
			if (!this.view) this.failed = refusalOf(e).error === 'RoomNotOpen' ? 'shut' : 'error';
			return;
		} finally {
			if (this.#did === did) this.#reading = false;
		}
		await this.#finishJoining(did);
	}

	#take(view: View) {
		this.view = view;
		this.failed = null;
		this.#readAt = Date.now();
	}

	/** Keep what is being written, as it is typed. */
	save(joining: number | null = null) {
		const did = this.#did;
		if (did) writeDraft({ did, note: this.note, modes: $state.snapshot(this.modes), joining });
	}

	/** Back from allowing it: join, if that is what they went for and they aren't in the circle already. */
	async #finishJoining(did: string) {
		const joining = readDraft(did)?.joining;
		if (!joining) return;
		this.save();
		if (this.view?.me) writeDraft(null);
		else if (this.view?.gate === 'member' && Date.now() - joining < JOINING_MS) await this.join();
	}

	/** Join with the note as written, going to their server first if this isn't allowed yet. */
	async join(): Promise<boolean> {
		this.problem = noteProblem(this.note) ?? modesProblem(this.modes);
		if (this.problem || this.doing) return false;
		if (account.pairwise === 'no') {
			this.save(Date.now());
			await account.allowPairwise();
			return false;
		}
		this.save();
		return this.#do('join', { note: cleanText(this.note), modes: $state.snapshot(this.modes) });
	}

	/** Put their own note and ways to meet in the form, to change them. */
	edit() {
		const me = this.view?.me;
		if (!me) return;
		this.note = me.note;
		this.modes = me.modes.length ? [...me.modes] : ['text'];
		this.problem = null;
	}

	async change(): Promise<boolean> {
		this.problem = noteProblem(this.note) ?? modesProblem(this.modes);
		if (this.problem) return false;
		return this.#do('updateMe', {
			note: cleanText(this.note),
			modes: $state.snapshot(this.modes)
		});
	}

	pause = (paused: boolean) => this.#do('updateMe', { paused });

	answer = (id: string, answer: 'accepted' | 'passed') => this.#do('answerIntro', { id, answer });

	leave = () => this.#do('leave', {});

	/** Do something and show the room as it is after. Whether it went well. */
	async #do(method: Doing, body: Record<string, unknown>): Promise<boolean> {
		const { session, did } = account;
		if (!session || !did || this.doing) return false;
		this.#become(did);
		this.doing = method;
		this.#acts++;
		this.problem = null;
		try {
			const view = await askPairwise(session, method, body);
			if (this.#did !== did) return false;
			this.#take(view);
			// The note is Pairwise's now, and the form starts from it the next time.
			if (method === 'join') writeDraft(null);
			return true;
		} catch (e) {
			if (this.#did !== did) return false;
			console.warn('Pairwise', e);
			if (notAllowedToAsk(e)) {
				account.cannotPairwise();
				this.problem = 'Your server didn’t let this site ask Pairwise. Allow it, and try again.';
			} else if (ownServerFailed(e)) {
				this.problem = 'Your server didn’t answer. Try again in a moment.';
			} else {
				this.problem = refused(refusalOf(e).error);
			}
			return false;
		} finally {
			if (this.#did === did) this.doing = null;
		}
	}
}

export const pairwise = new Pairwise();
