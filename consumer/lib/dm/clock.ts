/**
 * Bluesky messages, on the consumer's clock (docs/messages.md): answering
 * people who ask for them on the site, sending what is waiting, and hearing
 * a STOP. consumer.ts has how often each runs.
 *
 * What there is to say comes from push notifications (../push/clock.ts): the
 * database puts a write in the rooms down for people who asked for messages
 * as it claims it, and the push clock hands over announcements. So these need
 * push set up too.
 *
 * Optional, like push. Without DM_DID and DM_APP_PASSWORD in consumer/.env,
 * or without 006_dm.sql, nothing is sent and the site doesn't offer them.
 */

import type { Log } from '../log.ts';
import type { FetchJson } from '../net.ts';
import { REGISTER_METHOD } from '../push/names.ts';
import type { Announcement } from '../push/messages.ts';
import type { Checked } from '../push/proof.ts';
import { StoreError, type Store } from '../store.ts';
import { Chat, mayPass, type Sender } from './chat.ts';
import {
	lastWord,
	MESSAGE_KINDS,
	newsMessage,
	refusal,
	started,
	stopped,
	welcome,
	type ChatMessage,
	type MessageKind,
	type News
} from './words.ts';

/** How long to wait before asking again for a schema that didn't have 006. */
export const MISSING_RETRY_MS = 60 * 60_000;
/** How often the site is told the messages are being sent. dm_from() takes two hours without it to mean they aren't. */
const SENDING_MS = 20 * 60_000;
/** How long an ask waits for its proof's key, or for Bluesky, before it is answered with a failure. */
export const ASK_WAIT_MS = 20_000;
/** A message that couldn't be sent just then is tried again this often, for this long. */
export const AGAIN_MS = 60_000;
export const AGAIN_FOR_MS = 30 * 60_000;

/** Where someone stands, as dm_people keeps it. */
type Standing = 'new' | 'ok' | 'follow' | 'off' | 'blocked' | 'gone' | 'stopped';
type Person = { did: string; convo: string | null; said_at: string | null };
type Kept = { kinds: MessageKind[]; standing: Standing };

/** What an ask comes to: how things stand, null for someone who hasn't them on, or why it couldn't be done. */
export type Answer = Kept | { kinds: [] } | { failed: 'proof' | 'later' };

export type MessageOptions = {
	sender: Sender | null;
	plc?: string;
	/** Whose a proof is: PushClock.check. */
	check: (token: string, method: string, now: number) => Promise<Checked>;
	get?: FetchJson;
	fetch?: typeof fetch;
};

type Convo = { id?: string; lastMessage?: { id?: string; sender?: { did?: string } } };
/** A message to try again at `at`, first tried at `since`. */
type Late = { did: string; message: ChatMessage; since: number; at: number };

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);
const isKind = (k: unknown): k is MessageKind => (MESSAGE_KINDS as readonly unknown[]).includes(k);

export class MessageClock {
	#store: Pick<Store, 'rpc' | 'select'>;
	#log: Log;
	#options: MessageOptions;
	#chat: Chat | null;
	#missingAt: number | null = null;
	/** Whether the last look at the account's conversations worked: until then nothing is taken to send. */
	#up = false;
	#said = '';
	#toldAt = 0;
	/** The last message looked at in each conversation, so each is read once. */
	#looked = new Map<string, string>();
	#late: Late[] = [];

	constructor(store: Pick<Store, 'rpc' | 'select'>, log: Log, options: MessageOptions) {
		this.#store = store;
		this.#log = log;
		this.#options = options;
		this.#chat = options.sender && new Chat(options.sender, options);
	}

	/** Run one step, taking a 404 to mean the schema has no 006 yet. */
	async #step<T>(now: number, fn: (chat: Chat) => Promise<T>): Promise<T | null> {
		if (!this.#chat) return null;
		if (this.#missingAt !== null && now - this.#missingAt < MISSING_RETRY_MS) return null;
		try {
			const out = await fn(this.#chat);
			this.#missingAt = null;
			return out;
		} catch (e) {
			if (!(e instanceof StoreError && e.status === 404)) throw e;
			if (this.#missingAt === null) {
				this.#log.info(
					'messages: the schema has no tables for them, so none are sent. ' +
						'Run consumer/sql/006_dm.sql to start them; asking again hourly.'
				);
			}
			this.#missingAt = now;
			return null;
		}
	}

	/**
	 * Look at the account's conversations: for a STOP or a START, and to know
	 * that it can send at all, which is what has the site offer messages.
	 */
	inbox(now = Date.now()) {
		return this.#step(now, async (chat) => {
			let convos: Convo[];
			try {
				const page = await chat.get<{ convos?: Convo[] }>('chat.bsky.convo.listConvos', {
					limit: '100'
				});
				convos = Array.isArray(page?.convos) ? page.convos : [];
			} catch (e) {
				this.#up = false;
				// Said once for each thing that goes wrong, not every minute.
				const why = `${(e as Error)?.name}: ${(e as Error)?.message}`;
				if (why !== this.#said) {
					this.#log.warn(`messages: none are sent, the account can’t be used: ${why}`);
				}
				this.#said = why;
				return 0;
			}
			if (now - this.#toldAt >= SENDING_MS) {
				await this.#store.rpc('dm_sending', { p_handle: chat.handle });
				this.#toldAt = now;
			}
			if (!this.#up) this.#log.info(`messages: sending as @${chat.handle}`);
			this.#up = true;
			this.#said = '';

			const fresh = convos.filter(
				(c) =>
					typeof c?.id === 'string' &&
					/^[\w-]{1,100}$/.test(c.id) &&
					typeof c.lastMessage?.id === 'string' &&
					c.lastMessage.sender?.did !== chat.did &&
					this.#looked.get(c.id) !== c.lastMessage.id
			);
			if (!fresh.length) return 0;
			const people = await this.#store.select<Person & { standing: Standing }>(
				`dm_people?select=did,convo,said_at,standing&convo=in.(${fresh.map((c) => `"${c.id}"`).join(',')})`
			);
			let heard = 0;
			for (const convo of fresh) {
				const person = people.find((p) => p.convo === convo.id);
				try {
					if (person && (await this.#hear(chat, person, person.standing))) heard++;
					this.#looked.set(convo.id!, convo.lastMessage!.id!);
				} catch (e) {
					this.#log.warn(`messages: a reply not read: ${(e as Error)?.message ?? e}`);
				}
			}
			return heard;
		});
	}

	/** Do as someone's last STOP or START says, if there is one they haven't had an answer to. */
	async #hear(chat: Chat, person: Person, standing: Standing): Promise<'stop' | 'start' | null> {
		if (!person.convo) return null;
		const { messages } = await chat.get<{ messages?: unknown }>('chat.bsky.convo.getMessages', {
			convoId: person.convo,
			limit: '30'
		});
		const said = lastWord(messages, person.did, time(person.said_at));
		if (!said) return null;
		// Kept before it is answered, so that it is answered once.
		await this.#stands(person.did, said.word === 'stop' ? 'stopped' : 'ok', null, said.at);
		if ((said.word === 'stop') !== (standing === 'stopped')) {
			const answer = said.word === 'stop' ? stopped() : started();
			await this.#post(chat, person.convo, answer).catch((e) =>
				this.#log.warn(`messages: ${said.word} not answered: ${(e as Error)?.message ?? e}`)
			);
		}
		this.#log.info(`messages: someone said ${said.word}`);
		return said.word;
	}

	/** What people have asked on the site: check whose each is, do it, and leave the answer for them. */
	asks(now = Date.now()) {
		return this.#step(now, async (chat) => {
			const waiting = await this.#store.select<{
				ticket: string;
				proof: string;
				kinds: string[] | null;
				created_at: string;
			}>('dm_asks?select=ticket,proof,kinds,created_at&answer=is.null&order=created_at&limit=20');
			if (!waiting.length) return 0;
			const checks = await Promise.all(
				waiting.map((ask) => this.#options.check(ask.proof, REGISTER_METHOD, now))
			);
			const answers: { ticket: string; answer: Answer }[] = [];
			// One after another: someone who changes their mind quickly ends up with what they chose last.
			for (const [i, { ticket, kinds, created_at }] of waiting.entries()) {
				const checked = checks[i];
				const late = now - Date.parse(created_at) >= ASK_WAIT_MS;
				if ('unasked' in checked) {
					if (late) answers.push({ ticket, answer: { failed: 'later' } });
				} else if (!('did' in checked)) {
					answers.push({ ticket, answer: { failed: 'proof' } });
				} else {
					try {
						answers.push({ ticket, answer: await this.#answer(chat, checked.did, kinds, now) });
					} catch (e) {
						if (e instanceof StoreError && e.status === 404) throw e;
						this.#log.warn(`messages: an ask not done: ${(e as Error)?.message ?? e}`);
						if (late || !mayPass(e)) answers.push({ ticket, answer: { failed: 'later' } });
					}
				}
			}
			if (answers.length) await this.#store.rpc('dm_answered', { p_answers: answers });
			return answers.length;
		});
	}

	async #answer(chat: Chat, did: string, kinds: string[] | null, now: number): Promise<Answer> {
		if (kinds === null) {
			const [kept] = await this.#store.select<Kept>(
				`dm_people?select=kinds,standing&did=eq.${encodeURIComponent(did)}`
			);
			return kept ? { kinds: kept.kinds, standing: kept.standing } : { kinds: [] };
		}
		const wanted = kinds.filter(isKind);
		const kept = await this.#store.rpc<(Kept & { convo: string | null }) | null>('dm_choose', {
			p_did: did,
			p_kinds: wanted
		});
		if (!kept) return { kinds: [] };
		if (kept.standing === 'ok') return { kinds: kept.kinds, standing: 'ok' };
		// Not messaged yet, or not since something stopped it: the first message is how to find out.
		let standing: Standing = 'ok';
		let convo: string | null = null;
		try {
			convo = await this.#open(chat, did);
			await this.#post(chat, convo, welcome(kept.kinds));
		} catch (e) {
			const why = refusal(e as Error);
			if (!why) throw e;
			standing = why;
		}
		// What they said there before now, they have changed their mind about.
		await this.#stands(did, standing, convo, now);
		this.#log.info(`messages: turned on for someone, ${standing}`);
		return { kinds: kept.kinds, standing };
	}

	/** Send what is ready to go. */
	send(now = Date.now()) {
		return this.#step(now, async (chat) => {
			if (!this.#up) return 0;
			let n = 0;
			const due = this.#late.filter((l) => l.at <= now);
			this.#late = this.#late.filter((l) => l.at > now);
			for (const late of due) {
				const [person] = await this.#store.select<Person>(
					`dm_people?select=did,convo,said_at&standing=eq.ok&did=eq.${encodeURIComponent(late.did)}`
				);
				if (person && (await this.#deliver(chat, person, late, now))) n++;
			}

			const taken =
				(await this.#store.rpc<(Person & { items: News[] })[]>('dm_take', { p_limit: 20 })) ?? [];
			for (const { items, ...person } of taken) {
				const message = newsMessage(items);
				if (!message) continue;
				const late = { did: person.did, message, since: now, at: now };
				if (await this.#deliver(chat, person, late, now)) n++;
			}
			if (taken.length || due.length) {
				this.#log.info(
					`messages: ${n} sent of ${taken.length + due.length}` +
						(this.#late.length ? `, ${this.#late.length} to try again` : '')
				);
			}
			return n;
		});
	}

	/**
	 * Send one message, unless they have said STOP since the last look. One
	 * that fails for a reason that may pass is kept for later, and what
	 * Bluesky refuses is noted, so that the site can say so.
	 */
	async #deliver(chat: Chat, person: Person, late: Late, now: number): Promise<boolean> {
		try {
			if ((await this.#hear(chat, person, 'ok')) === 'stop') return false;
			const convo = person.convo ?? (await this.#open(chat, person.did));
			await this.#post(chat, convo, late.message);
			return true;
		} catch (e) {
			const why = refusal(e as Error);
			if (why) await this.#stands(person.did, why);
			else if (mayPass(e) && now - late.since < AGAIN_FOR_MS) {
				this.#late.push({ ...late, at: now + AGAIN_MS });
			} else this.#log.warn(`messages: one not sent: ${(e as Error)?.message ?? e}`);
			return false;
		}
	}

	/** New announcements, from the push clock: put down for everyone who asked for them. */
	announced(due: readonly Announcement[], now = Date.now()) {
		return this.#step(now, async () => {
			let n = 0;
			for (const { text, link } of due) {
				n += await this.#store.rpc<number>('dm_announce', { p_item: { text, link } });
			}
			return n;
		});
	}

	async #open(chat: Chat, did: string): Promise<string> {
		const { convo } = await chat.get<{ convo?: { id?: string } }>(
			'chat.bsky.convo.getConvoForMembers',
			{ members: did }
		);
		if (!convo?.id) throw new Error('Bluesky opened no conversation');
		return convo.id;
	}

	#post(chat: Chat, convoId: string, message: ChatMessage) {
		return chat.post('chat.bsky.convo.sendMessage', { convoId, message });
	}

	#stands(did: string, standing: Standing, convo: string | null = null, said?: number) {
		return this.#store.rpc('dm_stands', {
			p_did: did,
			p_standing: standing,
			p_convo: convo,
			p_said_at: said === undefined ? null : new Date(said).toISOString()
		});
	}
}
