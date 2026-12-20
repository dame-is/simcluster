/**
 * Where the rooms keep things, for now: this browser.
 *
 * Everything is one record in localStorage, mirrored to the person's other
 * tabs over a BroadcastChannel, so a second tab is a second visitor to the
 * same rooms. Nobody else can see any of it. The rooms only ever call the
 * functions here, so pointing them at a shared store later (the group's own
 * records on atproto, or a small service) means rewriting this file and no
 * room.
 */

import { seed } from './seed.ts';
import { cleanName, cleanText, safeUrl } from './text.ts';
import type {
	Answer,
	Author,
	Db,
	Experiment,
	GameId,
	Me,
	Message,
	Reply,
	Score,
	Thread
} from './types.ts';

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

class Store {
	db = $state<Db>(readDb());
	/** Who is using this browser, once they have given a name. */
	me = $state<Me | null>(readMe());

	#channel: BroadcastChannel | null = null;

	constructor() {
		if (typeof BroadcastChannel !== 'undefined') {
			this.#channel = new BroadcastChannel('simcluster:data');
			this.#channel.onmessage = (event: MessageEvent<string>) => {
				if (event.data === 'db') this.db = readDb();
				if (event.data === 'me') this.me = readMe();
			};
		}
	}

	#save() {
		if (!hasStorage) return;
		try {
			localStorage.setItem(DB_KEY, JSON.stringify(this.db));
			this.#channel?.postMessage('db');
		} catch {
			// Storage full or refused: the page keeps working from memory.
		}
	}

	/** Take a name. The first time, this is also what makes the person someone. */
	setName(raw: string): boolean {
		const name = cleanName(raw);
		if (!name) return false;
		this.me = { id: this.me?.id ?? newId(), name };
		if (hasStorage) {
			try {
				localStorage.setItem(ME_KEY, JSON.stringify(this.me));
				this.#channel?.postMessage('me');
			} catch {
				// As above.
			}
		}
		return true;
	}

	#author(): Author | null {
		return this.me ? { id: this.me.id, name: this.me.name } : null;
	}

	/* ── Chat ── */

	say(raw: string): Message | null {
		const by = this.#author();
		const text = cleanText(raw, 2000);
		if (!by || !text) return null;
		const message = { id: newId(), by, text, at: Date.now() };
		this.db.messages.push(message);
		// A chat is the recent past: keep the last few hundred lines.
		if (this.db.messages.length > 400) this.db.messages.splice(0, this.db.messages.length - 400);
		this.#save();
		return message;
	}

	/* ── Forum ── */

	startThread(rawTitle: string, rawBody: string): Thread | null {
		const by = this.#author();
		const title = cleanText(rawTitle, 140).replace(/\n/g, ' ');
		const body = cleanText(rawBody);
		if (!by || !title || !body) return null;
		const thread = { id: newId(), title, body, by, at: Date.now() };
		this.db.threads.push(thread);
		this.#save();
		return thread;
	}

	reply(thread: string, rawBody: string): Reply | null {
		const by = this.#author();
		const body = cleanText(rawBody);
		if (!by || !body || !this.db.threads.some((t) => t.id === thread)) return null;
		const reply = { id: newId(), thread, body, by, at: Date.now() };
		this.db.replies.push(reply);
		this.#save();
		return reply;
	}

	/* ── Lab ── */

	addExperiment(rawTitle: string, rawAbout: string, rawUrl: string): Experiment | null {
		const by = this.#author();
		const title = cleanText(rawTitle, 80).replace(/\n/g, ' ');
		const about = cleanText(rawAbout, 400);
		const url = safeUrl(rawUrl);
		if (!by || !title || !url) return null;
		const experiment = { id: newId(), title, about, url, by, at: Date.now(), votes: [by.id] };
		this.db.experiments.push(experiment);
		this.#save();
		return experiment;
	}

	/** Upvote an experiment, or take the upvote back. */
	toggleVote(id: string) {
		const me = this.me;
		const experiment = this.db.experiments.find((e) => e.id === id);
		if (!me || !experiment) return;
		const at = experiment.votes.indexOf(me.id);
		if (at < 0) experiment.votes.push(me.id);
		else experiment.votes.splice(at, 1);
		this.#save();
	}

	/* ── Arcade ── */

	addScore(game: GameId, value: number): Score | null {
		const by = this.#author();
		if (!by || !Number.isFinite(value)) return null;
		const score = { id: newId(), game, value, by, at: Date.now() };
		this.db.scores.push(score);
		this.#save();
		return score;
	}

	/* ── Icebreakers ── */

	answer(prompt: string, raw: string): Answer | null {
		const by = this.#author();
		const text = cleanText(raw, 600);
		if (!by || !text) return null;
		// One answer a question: answering again replaces the first.
		const old = this.db.answers.findIndex((a) => a.prompt === prompt && a.by.id === by.id);
		if (old >= 0) this.db.answers.splice(old, 1);
		const answer = { id: newId(), prompt, text, by, at: Date.now() };
		this.db.answers.push(answer);
		this.#save();
		return answer;
	}

	/** Forget everything written here and start the rooms over. The name is kept. */
	reset() {
		this.db = seed(Date.now());
		this.#save();
	}
}

export const store = new Store();
