/**
 * Where the rooms keep things. There are two places, and the rooms never
 * need to know which one they are using: they only call the functions here.
 *
 * - Shared: the group's rooms space on atproto, for a member who has signed
 *   in (src/lib/atproto/rooms.svelte.ts). Everyone in the group sees the
 *   same rooms.
 * - Practice: this browser. Everything is one record in localStorage,
 *   mirrored to the person's other tabs over a BroadcastChannel, so a second
 *   tab is a second visitor to the same rooms. Nobody else can see any of
 *   it. This is what a visitor who is not signed in, or not a member, gets,
 *   and what anyone gets while the group has no rooms space.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import { ROOMS_PUBLIC_READ } from '#lib/atproto/config.ts';
import type { SharedRooms } from '#lib/atproto/rooms.svelte.ts';
import { seed } from './seed.ts';
import { cleanName, cleanText, safeUrl } from './text.ts';
import type { Author, Db, GameId, Me } from './types.ts';

const DB_KEY = 'simcluster:demo:v1';
const ME_KEY = 'simcluster:me';

const hasStorage = typeof localStorage !== 'undefined';

const newId = () =>
	typeof crypto !== 'undefined' && 'randomUUID' in crypto
		? crypto.randomUUID()
		: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function isDb(v: unknown): v is Db {
	if (typeof v !== 'object' || v === null) return false;
	const db = v as Record<string, unknown>;
	return (
		db.v === 1 &&
		['messages', 'threads', 'replies', 'experiments', 'scores', 'answers'].every((key) =>
			Array.isArray(db[key])
		)
	);
}

function readDb(): Db {
	if (hasStorage) {
		try {
			const raw: unknown = JSON.parse(localStorage.getItem(DB_KEY) ?? 'null');
			if (isDb(raw)) return raw;
		} catch {
			// Unreadable: start again from the seed.
		}
	}
	return seed(Date.now());
}

function readMe(): Me | null {
	if (!hasStorage) return null;
	try {
		const raw: unknown = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null');
		if (typeof raw !== 'object' || raw === null) return null;
		const { id, name } = raw as Record<string, unknown>;
		return typeof id === 'string' && typeof name === 'string' && name ? { id, name } : null;
	} catch {
		return null;
	}
}

export type Mode = 'practice' | 'shared';

class Store {
	/** The practice rooms, in this browser. */
	#db = $state<Db>(readDb());
	/** The name given for the practice rooms. */
	#name = $state<Me | null>(readMe());
	/** The shared rooms, once opened. */
	shared = $state.raw<SharedRooms | null>(null);

	#channel: BroadcastChannel | null = null;
	/** Whose shared rooms are wanted: a member's DID, `public` for a read-only view, or null. */
	#want: string | null = null;

	constructor() {
		if (typeof BroadcastChannel !== 'undefined') {
			this.#channel = new BroadcastChannel('simcluster:data');
			this.#channel.onmessage = (event: MessageEvent<string>) => {
				if (event.data === 'db') this.#db = readDb();
				if (event.data === 'me') this.#name = readMe();
			};
		}
	}

	/**
	 * Which rooms are in use. The shared ones count from the moment they
	 * start opening, so nobody writes into the practice rooms thinking the
	 * group will see it; they fall back to practice if there turn out to be
	 * none this person can use.
	 */
	get mode(): Mode {
		const status = this.shared?.status;
		return status === 'opening' || status === 'live' || status === 'error' ? 'shared' : 'practice';
	}

	/** True while the shared rooms are being read for the first time. */
	get loading(): boolean {
		return this.mode === 'shared' && this.shared?.status === 'opening';
	}

	get db(): Db {
		return this.mode === 'shared' ? this.shared!.db : this.#db;
	}

	/**
	 * Who is writing. In the shared rooms, the signed-in member (nobody, in a
	 * read-only view). In the practice rooms, the name given here, or the
	 * signed-in account if none was.
	 */
	get me(): Me | null {
		if (this.mode === 'shared') {
			const did = this.shared!.did;
			return did ? { id: did, name: account.name } : null;
		}
		if (this.#name) return this.#name;
		return account.did ? { id: account.did, name: account.name } : null;
	}

	/** The name given for the practice rooms, if one was. */
	get practiceName(): string | null {
		return this.#name?.name ?? null;
	}

	/**
	 * Open the shared rooms for whoever can use them: a signed-in member
	 * reads and writes; anyone else reads, if the group made the rooms
	 * readable by anyone (src/lib/atproto/config.ts). The space library is
	 * loaded only then.
	 */
	async connect(session: OAuthSession | null, member: boolean) {
		const want = session && member ? session.did : ROOMS_PUBLIC_READ ? 'public' : null;
		if (want === this.#want) return;
		this.#want = want;
		this.shared?.close();
		this.shared = null;
		if (!want) return;
		const { SharedRooms } = await import('#lib/atproto/rooms.svelte.ts');
		if (this.#want !== want) return;
		this.shared = new SharedRooms(want === 'public' ? null : session);
	}

	#save() {
		if (!hasStorage) return;
		try {
			localStorage.setItem(DB_KEY, JSON.stringify(this.#db));
			this.#channel?.postMessage('db');
		} catch {
			// Storage full or refused: the page keeps working from memory.
		}
	}

	/** Take a name for the practice rooms. */
	setName(raw: string): boolean {
		const name = cleanName(raw);
		if (!name) return false;
		this.#name = { id: this.#name?.id ?? newId(), name };
		if (hasStorage) {
			try {
				localStorage.setItem(ME_KEY, JSON.stringify(this.#name));
				this.#channel?.postMessage('me');
			} catch {
				// As above.
			}
		}
		return true;
	}

	#author(): Author | null {
		const me = this.me;
		return me ? { id: me.id, name: me.name } : null;
	}

	/** The shared rooms, when they are the ones in use. */
	#live(): SharedRooms | null {
		return this.mode === 'shared' ? this.shared : null;
	}

	/*
	 * Each of these returns the new thing's id, or null when there was
	 * nothing to write (no text, nobody writing).
	 */

	/* ── Chat ── */

	say(raw: string): string | null {
		const text = cleanText(raw, 2000);
		if (!text) return null;
		const live = this.#live();
		if (live) return live.say(text);
		const by = this.#author();
		if (!by) return null;
		const message = { id: newId(), by, text, at: Date.now() };
		this.#db.messages.push(message);
		// A chat is the recent past: keep the last few hundred lines.
		if (this.#db.messages.length > 400) this.#db.messages.splice(0, this.#db.messages.length - 400);
		this.#save();
		return message.id;
	}

	/* ── Forum ── */

	startThread(rawTitle: string, rawBody: string): string | null {
		const title = cleanText(rawTitle, 140).replace(/\n/g, ' ');
		const body = cleanText(rawBody);
		if (!title || !body) return null;
		const live = this.#live();
		if (live) return live.startThread(title, body);
		const by = this.#author();
		if (!by) return null;
		const thread = { id: newId(), title, body, by, at: Date.now() };
		this.#db.threads.push(thread);
		this.#save();
		return thread.id;
	}

	reply(thread: string, rawBody: string): string | null {
		const body = cleanText(rawBody);
		if (!body || !this.db.threads.some((t) => t.id === thread)) return null;
		const live = this.#live();
		if (live) return live.reply(thread, body);
		const by = this.#author();
		if (!by) return null;
		const reply = { id: newId(), thread, body, by, at: Date.now() };
		this.#db.replies.push(reply);
		this.#save();
		return reply.id;
	}

	/* ── Lab ── */

	addExperiment(rawTitle: string, rawAbout: string, rawUrl: string): string | null {
		const title = cleanText(rawTitle, 80).replace(/\n/g, ' ');
		const about = cleanText(rawAbout, 400);
		const url = safeUrl(rawUrl);
		if (!title || !url) return null;
		const live = this.#live();
		if (live) return live.addExperiment(title, about, url);
		const by = this.#author();
		if (!by) return null;
		const experiment = { id: newId(), title, about, url, by, at: Date.now(), votes: [by.id] };
		this.#db.experiments.push(experiment);
		this.#save();
		return experiment.id;
	}

	/** Upvote an experiment, or take the upvote back. */
	toggleVote(id: string) {
		const live = this.#live();
		if (live) return live.toggleVote(id);
		const me = this.me;
		const experiment = this.#db.experiments.find((e) => e.id === id);
		if (!me || !experiment) return;
		const at = experiment.votes.indexOf(me.id);
		if (at < 0) experiment.votes.push(me.id);
		else experiment.votes.splice(at, 1);
		this.#save();
	}

	/* ── Arcade ── */

	addScore(game: GameId, value: number): string | null {
		if (!Number.isFinite(value)) return null;
		const live = this.#live();
		if (live) return live.addScore(game, value);
		const by = this.#author();
		if (!by) return null;
		const score = { id: newId(), game, value, by, at: Date.now() };
		this.#db.scores.push(score);
		this.#save();
		return score.id;
	}

	/* ── Icebreakers ── */

	answer(prompt: string, raw: string): string | null {
		const text = cleanText(raw, 600);
		if (!text) return null;
		const live = this.#live();
		if (live) return live.answer(prompt, text);
		const by = this.#author();
		if (!by) return null;
		// One answer a question: answering again replaces the first.
		const old = this.#db.answers.findIndex((a) => a.prompt === prompt && a.by.id === by.id);
		if (old >= 0) this.#db.answers.splice(old, 1);
		const answer = { id: newId(), prompt, text, by, at: Date.now() };
		this.#db.answers.push(answer);
		this.#save();
		return answer.id;
	}

	/** Forget everything written in the practice rooms and start them over. The name is kept. */
	reset() {
		this.#db = seed(Date.now());
		this.#save();
	}
}

export const store = new Store();
