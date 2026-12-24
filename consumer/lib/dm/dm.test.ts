import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as site from '#lib/dm/dm.ts';
import { readConfig } from '../config.ts';
import { quiet } from '../log.ts';
import { StoreError } from '../store.ts';
import { RELAY_REASONS, RELAY_ROOMS, REPORT_ROOMS } from '../push/names.ts';
import type { Checked } from '../push/proof.ts';
import { Chat, REFUSED_PAUSE_MS } from './chat.ts';
import { AGAIN_MS, ASK_WAIT_MS, MessageClock, MISSING_RETRY_MS } from './clock.ts';
import {
	lastWord,
	MESSAGE_KINDS,
	newsMessage,
	refusal,
	roomLink,
	started,
	stopped,
	welcome,
	type ChatMessage,
	type News
} from './words.ts';

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const SENDER = 'did:plc:gq4fo3u6tqzzdkjlwzpb23tj';
const now = Date.UTC(2026, 11, 23, 12);
const iso = (ms: number) => new Date(ms).toISOString();

/** The words each link of a message covers, as Bluesky counts them, and where it goes. */
const links = ({ text, facets }: ChatMessage) =>
	facets.map((f) => [
		Buffer.from(text).subarray(f.index.byteStart, f.index.byteEnd).toString(),
		f.features[0].uri
	]);

/** What every one of them ends with. */
const FOOT = '\n\nChange what you get: simcluster.net/settings/notifications\nReply STOP to stop.';
const SETTINGS = [
	'simcluster.net/settings/notifications',
	'https://simcluster.net/settings/notifications'
];

// ── What they say ──

describe('what a message says', () => {
	const mention: News = {
		kind: 'rooms',
		why: 'mention',
		room: 'chat',
		path: '/chat?channel=art#line-did_plc_ada~3lbcdefghij2a'
	};

	it('says what and where, and nothing of who', () => {
		const message = newsMessage([mention])!;
		expect(message.text).toBe(
			`You were mentioned in the chat: simcluster.net/chat?channel=art${FOOT}`
		);
		expect(links(message)).toEqual([
			['simcluster.net/chat?channel=art', 'https://simcluster.net/chat?channel=art'],
			SETTINGS
		]);
		const all = RELAY_REASONS.flatMap((why) =>
			(why === 'report' ? REPORT_ROOMS : RELAY_ROOMS).map((room): News => ({
				kind: 'rooms',
				why,
				room,
				path: `/polls?poll=${encodeURIComponent(`${ADA}/3lbcdefghij2a`)}#line-did_plc_ada`
			}))
		);
		expect(all.filter((item) => !newsMessage([item]))).toEqual([]);
		expect(JSON.stringify(newsMessage(all))).not.toMatch(/ada/);
	});

	it('puts what is alike in one line, the most about them first', () => {
		const comment: News = { kind: 'rooms', why: 'comment', room: 'polls', path: '/polls?poll=x' };
		const call: News = { kind: 'rooms', why: 'call', room: 'chat', path: '/chat' };
		expect(newsMessage([comment, mention, mention, call])!.text).toBe(
			[
				'You were called to the chat: simcluster.net/chat',
				'You were mentioned 2 times in the chat: simcluster.net/chat?channel=art',
				'Someone commented on your poll: simcluster.net/polls'
			].join('\n') + FOOT
		);
	});

	it('counts what was reported by the room it was in, and links to the back room', () => {
		const report = (room: string): News => ({
			kind: 'rooms',
			why: 'report',
			room,
			path: '/backroom'
		});
		const message = newsMessage([
			report('chat'),
			report('redthat'),
			mention,
			report('chat'),
			report('attic')
		])!;
		expect(message.text).toBe(
			[
				'You were mentioned in the chat: simcluster.net/chat?channel=art',
				'2 things were reported in the chat: simcluster.net/backroom',
				'Something was reported on redth.at: simcluster.net/backroom'
			].join('\n') + FOOT
		);
		expect(links(message)[1]).toEqual([
			'simcluster.net/backroom',
			'https://simcluster.net/backroom'
		]);
		expect(newsMessage([report('attic')])).toBeNull();
	});

	it('says which rooms have something new, after what is about them', () => {
		const news = (...rooms: string[]): News => ({ kind: 'news', rooms });
		const one = newsMessage([news('whiteboard')])!;
		expect(one.text).toMatch(/^New in the whiteboard: simcluster\.net\/whiteboard\n/);
		const several = newsMessage([news('polls', 'chat', 'icebreakers', 'attic'), mention])!;
		expect(several.text.split('\n').slice(0, 2)).toEqual([
			'You were mentioned in the chat: simcluster.net/chat?channel=art',
			'New in the chat, the polls and Icebreakers: simcluster.net'
		]);
		expect(links(several)[1]).toEqual(['simcluster.net', 'https://simcluster.net']);
		expect(newsMessage([news('attic')])).toBeNull();
		expect(newsMessage([{ kind: 'news', rooms: 'chat' }])).toBeNull();
	});

	it('says how much is new and where, a line and a link for each room', () => {
		const news = (rooms: string[], about: Record<string, unknown>): News => ({
			kind: 'news',
			rooms,
			about
		});
		expect(newsMessage([news(['chat'], { 'chat:chat': 6 })])!.text).toBe(
			`6 new messages in the chat: simcluster.net/chat${FOOT}`
		);
		const message = newsMessage([
			news(['chat', 'polls', 'photos'], { 'chat:polls': 2, 'polls:comment': 1 }),
			news(['chat'], { 'chat:polls': 1, 'arcade:score': 3, 'chat:chat': 'x' })
		])!;
		expect(message.text.split('\n').slice(0, 4)).toEqual([
			'3 new messages in the Polls chat: simcluster.net/chat?channel=polls',
			'1 new comment on a poll: simcluster.net/polls',
			'New in Photos: simcluster.net/photos',
			''
		]);
		expect(links(message).map(([, to]) => to)).toEqual([
			'https://simcluster.net/chat?channel=polls',
			'https://simcluster.net/polls',
			'https://simcluster.net/photos',
			SETTINGS[1]
		]);
	});

	it('names the channel someone was mentioned in, when it is one there is', () => {
		const path = '/chat?channel=polls#line-did_plc_ada~3lbcdefghij2a';
		const said = (why: string) =>
			newsMessage([{ kind: 'rooms', why, room: 'chat', path }])!.text.split(':')[0];
		expect(said('mention')).toBe('You were mentioned in the Polls chat');
		expect(said('reply')).toBe('Someone replied to you in the Polls chat');
		expect(said('call')).toBe('You were called to the Polls chat');
	});

	it('sends a digest as a list under its name, after everything else', () => {
		const missed: News = {
			kind: 'news',
			every: 'week',
			rooms: ['polls', 'chat'],
			about: { comments: 1, replies: 2, spam: 4, mentions: 'many' }
		};
		const message = newsMessage([missed, mention])!;
		expect(message.text).toBe(
			[
				'You were mentioned in the chat: simcluster.net/chat?channel=art',
				'Your weekly digest:',
				'• 2 replies to you',
				'• 1 comment on your polls',
				'• New in the chat and the polls',
				'simcluster.net'
			].join('\n') + FOOT
		);
		expect(links(message)[1]).toEqual(['simcluster.net', 'https://simcluster.net']);
		expect(newsMessage([{ kind: 'news', every: 'day', rooms: ['chat'], about: {} }])!.text).toMatch(
			/^Your daily digest:\n• New in the chat\n/
		);
		const counted = { mentions: 1, 'chat:chat': 12, 'arcade:score': 5 };
		expect(
			newsMessage([{ kind: 'news', every: 'day', rooms: ['chat', 'arcade'], about: counted }])!.text
		).toMatch(
			/^Your daily digest:\n• 1 mention of you\n• 12 new messages in the chat\n• New scores in the arcade\n/
		);
		expect(newsMessage([{ kind: 'news', every: 'day', rooms: ['attic'], about: null }])).toBeNull();
	});

	it('says a reply to their answer, and links no further than Icebreakers', () => {
		const reply: News = {
			kind: 'rooms',
			why: 'answer-reply',
			room: 'icebreakers',
			path: `/icebreakers?q=${encodeURIComponent(`${ADA}/3lbcdefghij2a`)}`
		};
		expect(newsMessage([reply])!.text).toMatch(
			/^Someone replied to your answer: simcluster\.net\/icebreakers\n/
		);
		expect(newsMessage([reply, reply])!.text).toMatch(/^2 replies to your answer:/);
		expect(newsMessage([{ ...reply, why: 'mention' }])!.text).toMatch(
			/^You were mentioned in Icebreakers:/
		);
	});

	it('gives an announcement’s words and link, with the link’s bytes counted right', () => {
		const message = newsMessage([
			{ kind: 'announcements', text: 'Café night 🎉 tonight', link: '/arcade' }
		])!;
		expect(message.text).toMatch(/^Announcement: Café night 🎉 tonight\nsimcluster\.net\/arcade\n/);
		expect(links(message)).toEqual([
			['simcluster.net/arcade', 'https://simcluster.net/arcade'],
			SETTINGS
		]);
		for (const link of [null, 'https://example.com', '//example.com', 'javascript:alert(1)']) {
			const [[, to]] = links(newsMessage([{ kind: 'announcements', text: 'Hi', link }])!);
			expect(to).toBe('https://simcluster.net/notifications');
		}
	});

	it('stays within what Bluesky takes, and says where the rest is', () => {
		const long = Array.from({ length: 5 }, (): News => ({
			kind: 'announcements',
			text: 'word '.repeat(300),
			link: null
		}));
		const { text } = newsMessage(long)!;
		expect(text.length).toBeLessThan(1000);
		expect(text).toContain(`More: simcluster.net/notifications${FOOT}`);
	});

	it('says nothing for what the site doesn’t send', () => {
		expect(newsMessage([])).toBeNull();
		expect(newsMessage([{ kind: 'rooms', why: 'spam', room: 'chat', path: '/' }])).toBeNull();
		expect(newsMessage([{ kind: 'announcements', text: '  ' }])).toBeNull();
	});

	it('links to the room and no further', () => {
		expect(roomLink('chat', '/chat#line-a')).toBe('https://simcluster.net/chat');
		expect(roomLink('chat', `/chat?channel=${ADA}`)).toBe('https://simcluster.net/chat');
		expect(roomLink('polls', '/polls?poll=a')).toBe('https://simcluster.net/polls');
		expect(roomLink('elsewhere', '//example.com')).toBe('https://simcluster.net/notifications');
	});

	it('begins by saying what will come and how to stop it', () => {
		const message = welcome(['announcements', 'rooms']);
		expect(message.text).toContain(
			'here from simcluster.net: mentions, replies, comments on your polls and announcements.'
		);
		const most = ' Three a day at most, not counting announcements and digests.';
		expect(message.text.endsWith(most + FOOT)).toBe(true);
		expect(welcome(['announcements', 'digest:weekly', 'reports']).text).not.toContain('Three');
		expect(links(message)).toEqual([SETTINGS]);
		expect(welcome(['announcements']).text).toContain('simcluster.net: announcements.');
		expect(welcome(['mentions', 'room:chat', 'room:polls']).text).toContain(
			': mentions and what’s new in the rooms you picked.'
		);
		expect(welcome(['mentions', 'announcements', 'digest:weekly']).text).toContain(
			': mentions, announcements and a weekly digest.'
		);
	});
});

describe('the answers to STOP and START', () => {
	it('say how to undo it, and where to change what comes', () => {
		expect(stopped().text).toBe(
			'Okay, no more messages. Reply START to get them again, or change what you get: simcluster.net/settings/notifications'
		);
		expect(started().text).toBe(`Okay, you’ll get them again.${FOOT}`);
		expect([links(stopped()), links(started())]).toEqual([[SETTINGS], [SETTINGS]]);
	});
});

describe('what a reply means', () => {
	const m = (text: string, at: number, did = BO) => ({ text, sentAt: iso(at), sender: { did } });

	it('takes the last STOP or START from them since they were last heard', () => {
		expect(lastWord([m('Stop.', now)], BO, 0)).toEqual({ word: 'stop', at: now });
		expect(lastWord([m('start', now), m('STOP', now - 1)], BO, 0)!.word).toBe('start');
		expect(lastWord([m('thanks!', now), m('STOP', now - 1)], BO, 0)!.word).toBe('stop');
		expect(lastWord([m('STOP', now)], BO, now)).toBeNull();
		expect(lastWord([m('Reply STOP to stop', now)], BO, 0)).toBeNull();
		expect(lastWord([m('STOP', now, SENDER)], BO, 0)).toBeNull();
		expect(lastWord([{ text: 'STOP' }, null, 4], BO, 0)).toBeNull();
		expect(lastWord('no', BO, 0)).toBeNull();
	});

	it('knows why Bluesky wouldn’t let one through', () => {
		expect(refusal({ name: 'NotFollowedBySender' })).toBe('follow');
		expect(refusal({ name: 'MessagesDisabled' })).toBe('off');
		expect(refusal({ name: 'BlockedSubject' })).toBe('blocked');
		expect(refusal({ name: 'RecipientNotFound' })).toBe('gone');
		const old = 'recipient requires incoming messages to come from someone they follow';
		expect(refusal({ name: 'InvalidRequest', message: old })).toBe('follow');
		expect(refusal({ name: 'InvalidRequest', message: 'something else' })).toBeNull();
		expect(refusal({ name: 'HTTP502' })).toBeNull();
	});
});

// ── A stand-in for the account's server and Bluesky's chat ──

type Reply = { status: number; body: unknown };
const fail = (status: number, error: string, message = error): Reply => ({
	status,
	body: { error, message }
});

function bluesky() {
	const calls: { nsid: string; body: any; headers: Record<string, string> }[] = [];
	/** Answers to give in place of the usual, by method, each once. */
	const next: Record<string, Reply[]> = {};
	const messages: Record<string, { id: string; text: string; sentAt: string; sender: any }[]> = {};
	let n = 0;
	let tokens = 0;
	const say = (convo: string, did: string, text: string, at = now) =>
		(messages[convo] ??= []).unshift({
			id: `m${++n}`,
			text,
			sentAt: iso(at),
			sender: { did }
		});
	const usual = (nsid: string, params: URLSearchParams, body: any): unknown => {
		switch (nsid) {
			case 'com.atproto.server.createSession':
			case 'com.atproto.server.refreshSession':
				tokens++;
				return {
					handle: 'news.example.com',
					accessJwt: `access${tokens}`,
					refreshJwt: `r${tokens}`
				};
			case 'chat.bsky.convo.listConvos':
				return {
					convos: Object.entries(messages).map(([id, list]) => ({ id, lastMessage: list[0] }))
				};
			case 'chat.bsky.convo.getMessages':
				return { messages: messages[params.get('convoId')!] ?? [] };
			case 'chat.bsky.convo.getConvoForMembers':
				return { convo: { id: `convo-${params.get('members')!.split(':')[2]}` } };
			case 'chat.bsky.convo.sendMessage':
				say(body.convoId, SENDER, body.message.text);
				return {};
		}
	};
	return {
		calls,
		next,
		say,
		/** What the account has sent, as `convo: words`. */
		get sent() {
			return calls
				.filter((c) => c.nsid === 'chat.bsky.convo.sendMessage' && !c.headers.failed)
				.map((c) => `${c.body.convoId}: ${c.body.message.text}`);
		},
		count: (nsid: string) => calls.filter((c) => c.nsid.endsWith(nsid)).length,
		get: async (url: string) => ({
			status: url.includes('plc') ? 200 : 404,
			body: { service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.example.com' }] },
			headers: new Headers()
		}),
		fetch: (async (url: string, init: RequestInit) => {
			const { pathname, searchParams, origin } = new URL(url);
			expect(origin).toBe('https://pds.example.com');
			const nsid = pathname.split('/').pop()!;
			const body = init.body ? JSON.parse(init.body as string) : null;
			const headers = { ...(init.headers as Record<string, string>) };
			const answer = next[nsid]?.shift();
			if (answer) headers.failed = 'yes';
			calls.push({ nsid, body, headers });
			const { status, body: out } = answer ?? {
				status: 200,
				body: usual(nsid, searchParams, body)
			};
			return new Response(JSON.stringify(out), { status });
		}) as unknown as typeof fetch
	};
}

const sender = { did: SENDER, password: 'aaaa-bbbb-cccc-dddd' };

describe('signed in to send', () => {
	afterEach(() => void vi.useRealTimers());

	it('signs in once, and passes calls on to Bluesky’s chat', async () => {
		const net = bluesky();
		const chat = new Chat(sender, net);
		await Promise.all([
			chat.get('chat.bsky.convo.listConvos', { limit: '1' }),
			chat.get('chat.bsky.convo.listConvos', { limit: '1' })
		]);
		expect(net.count('createSession')).toBe(1);
		expect(chat.handle).toBe('news.example.com');
		const call = net.calls.at(-1)!;
		expect(call.headers['atproto-proxy']).toBe('did:web:api.bsky.chat#bsky_chat');
		expect(call.headers.Authorization).toBe('Bearer access1');
	});

	it('renews a session that has run out, without signing in again', async () => {
		const net = bluesky();
		const chat = new Chat(sender, net);
		await chat.get('chat.bsky.convo.listConvos', { limit: '1' });
		net.next['chat.bsky.convo.listConvos'] = [fail(400, 'ExpiredToken')];
		await chat.get('chat.bsky.convo.listConvos', { limit: '1' });
		expect(net.calls.at(-1)!.headers.Authorization).toBe('Bearer access2');
		expect([net.count('createSession'), net.count('refreshSession')]).toEqual([1, 1]);
	});

	it('doesn’t try a wrong password again and again', async () => {
		vi.useFakeTimers({ now });
		const net = bluesky();
		const wrong = fail(401, 'AuthenticationRequired');
		net.next['com.atproto.server.createSession'] = [wrong, wrong];
		const chat = new Chat(sender, net);
		const ask = () => chat.get('chat.bsky.convo.listConvos', { limit: '1' });
		await expect(ask()).rejects.toThrow();
		await expect(ask()).rejects.toThrow();
		expect(net.count('createSession')).toBe(1);
		vi.setSystemTime(now + REFUSED_PAUSE_MS);
		await expect(ask()).rejects.toThrow();
		expect(net.count('createSession')).toBe(2);
	});
});

// ── The clock ──

type Row = {
	did: string;
	kinds: string[];
	standing: string;
	convo: string | null;
	said_at: string | null;
};

/** The database, as 006_dm.sql has it, near enough (consumer/sql/test_dm.sql checks the real one). */
function database() {
	const people = new Map<string, Row>();
	const db = {
		missing: false,
		people,
		asks: [] as {
			ticket: string;
			proof: string;
			kinds: string[] | null;
			created_at: string;
			answer?: unknown;
		}[],
		queue: [] as { did: string; item: News }[],
		sending: null as string | null,
		async rpc<T>(fn: string, a: any): Promise<T> {
			if (db.missing) throw new StoreError('not found', 404);
			const person = people.get(a.p_did);
			switch (fn) {
				case 'dm_sending':
					db.sending = a.p_handle;
					break;
				case 'dm_answered':
					for (const { ticket, answer } of a.p_answers)
						db.asks.find((x) => x.ticket === ticket)!.answer = answer;
					break;
				case 'dm_choose': {
					if (!a.p_kinds.length) {
						people.delete(a.p_did);
						return null as T;
					}
					const row: Row = {
						did: a.p_did,
						kinds: a.p_kinds,
						standing: person?.standing === 'ok' ? 'ok' : 'new',
						convo: person?.convo ?? null,
						said_at: person?.said_at ?? null
					};
					people.set(a.p_did, row);
					return row as T;
				}
				case 'dm_stands':
					if (person) {
						person.standing = a.p_standing;
						person.convo = a.p_convo ?? person.convo;
						person.said_at = a.p_said_at ?? person.said_at;
					}
					break;
				case 'dm_announce': {
					const to = [...people.values()].filter((p) => p.kinds.includes('announcements'));
					for (const p of to)
						db.queue.push({ did: p.did, item: { kind: 'announcements', ...a.p_item } });
					return to.length as T;
				}
				case 'dm_take': {
					const due = Object.groupBy(db.queue.splice(0), (q) => q.did);
					return Object.entries(due).map(([did, list]) => ({
						did,
						convo: people.get(did)!.convo,
						said_at: people.get(did)!.said_at,
						items: list!.map((q) => q.item)
					})) as T;
				}
			}
			return null as T;
		},
		async select<T>(path: string): Promise<T[]> {
			if (db.missing) throw new StoreError('not found', 404);
			if (path.startsWith('dm_asks')) return db.asks.filter((a) => a.answer === undefined) as T[];
			const rows = [...people.values()].filter(
				(p) =>
					(!path.includes('standing=eq.ok') || p.standing === 'ok') &&
					(path.includes(`did=eq.${encodeURIComponent(p.did)}`) || path.includes(`"${p.convo}"`))
			);
			return rows as T[];
		}
	};
	return db;
}

describe('the messages’ clock', () => {
	let net: ReturnType<typeof bluesky>;
	let db: ReturnType<typeof database>;
	let clock: MessageClock;
	let checked: Record<string, Checked>;

	beforeEach(() => {
		net = bluesky();
		db = database();
		checked = { bo: { did: BO }, bad: { refused: 'No.' }, slow: { unasked: 'Not yet.' } };
		clock = new MessageClock(db, quiet, {
			sender,
			check: async (token) => checked[token],
			get: net.get,
			fetch: net.fetch
		});
	});
	afterEach(() => void vi.useRealTimers());

	const ask = (proof: string, kinds: string[] | null, at = now) => {
		const made = { ticket: `t${db.asks.length}`, proof, kinds, created_at: iso(at) } as {
			answer?: unknown;
		} & (typeof db.asks)[number];
		db.asks.push(made);
		return made;
	};
	const on = async (kinds = ['announcements', 'rooms']) => {
		ask('bo', kinds);
		await clock.asks(now);
		await clock.inbox(now);
	};
	const mention: News = { kind: 'rooms', why: 'mention', room: 'chat', path: '/chat' };

	it('turns them on for whoever signed the proof, with a first message', async () => {
		const asked = ask('bo', ['rooms', 'nonsense']);
		await clock.asks(now);
		expect(asked.answer).toEqual({ kinds: ['rooms'], standing: 'ok' });
		expect(net.sent).toHaveLength(1);
		expect(net.sent[0]).toMatch(
			/^convo-bo: You’ll get messages here from simcluster.net: mentions/
		);
		expect(db.people.get(BO)).toMatchObject({ standing: 'ok', convo: 'convo-bo' });
	});

	it('only says how things stand when that is all that is asked, and sends nothing', async () => {
		const before = ask('bo', null);
		await clock.asks(now);
		expect(before.answer).toEqual({ kinds: [] });
		await on();
		const after = ask('bo', null);
		await clock.asks(now);
		expect(after.answer).toEqual({ kinds: ['announcements', 'rooms'], standing: 'ok' });
		expect(net.sent).toHaveLength(1);
	});

	it('changes what someone gets without another message, and forgets them when they turn it off', async () => {
		await on();
		const fewer = ask('bo', ['rooms']);
		await clock.asks(now);
		expect(fewer.answer).toEqual({ kinds: ['rooms'], standing: 'ok' });
		const off = ask('bo', []);
		await clock.asks(now);
		expect(off.answer).toEqual({ kinds: [] });
		expect(db.people.size).toBe(0);
		expect(net.sent).toHaveLength(1);
	});

	it('says when Bluesky won’t let it through, and tries afresh when asked again', async () => {
		net.next['chat.bsky.convo.getConvoForMembers'] = [fail(400, 'NotFollowedBySender')];
		const first = ask('bo', ['rooms']);
		await clock.asks(now);
		expect(first.answer).toEqual({ kinds: ['rooms'], standing: 'follow' });
		expect(net.sent).toHaveLength(0);
		const second = ask('bo', ['rooms']);
		await clock.asks(now);
		expect(second.answer).toEqual({ kinds: ['rooms'], standing: 'ok' });
		expect(net.sent).toHaveLength(1);
	});

	it('refuses a bad proof, and waits only so long for a key or for Bluesky', async () => {
		const bad = ask('bad', ['rooms']);
		const slow = ask('slow', ['rooms']);
		await clock.asks(now);
		expect(bad.answer).toEqual({ failed: 'proof' });
		expect(slow.answer).toBeUndefined();
		await clock.asks(now + ASK_WAIT_MS);
		expect(slow.answer).toEqual({ failed: 'later' });

		net.next['chat.bsky.convo.sendMessage'] = [fail(502, 'Down'), fail(502, 'Down')];
		const down = ask('bo', ['rooms']);
		await clock.asks(now);
		expect(down.answer).toBeUndefined();
		await clock.asks(now + ASK_WAIT_MS);
		expect(down.answer).toEqual({ failed: 'later' });
	});

	it('sends what is waiting as one message each', async () => {
		await on();
		db.queue.push({ did: BO, item: mention }, { did: BO, item: { ...mention, why: 'reply' } });
		await clock.announced([{ uri: 'at://a/b/c', rkey: 'c', text: 'Party', link: null, at: now }]);
		expect(await clock.send(now)).toBe(1);
		expect(net.sent.at(-1)).toMatch(/mentioned.*\nSomeone replied.*\nAnnouncement: Party/);
		expect(await clock.send(now)).toBe(0);
	});

	it('takes nothing to send while the account can’t be used, and the site isn’t told it can', async () => {
		db.people.set(BO, { did: BO, kinds: ['rooms'], standing: 'ok', convo: 'c', said_at: null });
		db.queue.push({ did: BO, item: mention });
		net.next['chat.bsky.convo.listConvos'] = [fail(403, 'Forbidden', 'Bad token scope')];
		await clock.inbox(now);
		expect(await clock.send(now)).toBe(0);
		expect([db.queue.length, db.sending]).toEqual([1, null]);
		await clock.inbox(now + 60_000);
		expect(db.sending).toBe('news.example.com');
		expect(await clock.send(now + 60_000)).toBe(1);
	});

	it('stops at STOP, says so once, and starts again at START', async () => {
		await on();
		net.say('convo-bo', BO, 'stop', now + 1000);
		expect(await clock.inbox(now + 2000)).toBe(1);
		expect(db.people.get(BO)!.standing).toBe('stopped');
		expect(net.sent.at(-1)).toMatch(/no more messages/);
		net.say('convo-bo', BO, 'STOP', now + 3000);
		await clock.inbox(now + 4000);
		expect(net.sent).toHaveLength(2);
		net.say('convo-bo', BO, 'START', now + 5000);
		await clock.inbox(now + 6000);
		expect(db.people.get(BO)!.standing).toBe('ok');
		expect(net.sent.at(-1)).toMatch(/get them again/);
	});

	it('hears a STOP said a moment before a message goes', async () => {
		await on();
		db.queue.push({ did: BO, item: mention });
		net.say('convo-bo', BO, 'STOP', now + 1000);
		expect(await clock.send(now + 2000)).toBe(0);
		expect(net.sent.some((s) => s.includes('mentioned in'))).toBe(false);
		expect(db.people.get(BO)!.standing).toBe('stopped');
	});

	it('leaves an old STOP behind once they have turned it on again on the site', async () => {
		await on();
		net.say('convo-bo', BO, 'STOP', now + 1000);
		await clock.inbox(now + 2000);
		ask('bo', ['rooms'], now + 3000);
		await clock.asks(now + 3000);
		expect(db.people.get(BO)!.standing).toBe('ok');
		db.queue.push({ did: BO, item: mention });
		expect(await clock.send(now + 4000)).toBe(1);
	});

	it('reads each reply once, and only from people who asked for messages', async () => {
		await on();
		net.say('convo-stranger', ADA, 'STOP', now + 1000);
		net.say('convo-bo', BO, 'thanks', now + 1000);
		await clock.inbox(now + 2000);
		const read = net.count('getMessages');
		await clock.inbox(now + 62_000);
		expect(net.count('getMessages')).toBe(read);
		expect(net.sent).toHaveLength(1);
	});

	it('tries again when Bluesky is in trouble, but not after a STOP', async () => {
		await on();
		db.queue.push({ did: BO, item: mention });
		net.next['chat.bsky.convo.sendMessage'] = [fail(429, 'RateLimitExceeded')];
		expect(await clock.send(now)).toBe(0);
		expect(await clock.send(now + 1000)).toBe(0);
		expect(await clock.send(now + AGAIN_MS)).toBe(1);

		db.queue.push({ did: BO, item: mention });
		net.next['chat.bsky.convo.sendMessage'] = [fail(502, 'Down')];
		await clock.send(now + AGAIN_MS);
		db.people.get(BO)!.standing = 'stopped';
		expect(await clock.send(now + 2 * AGAIN_MS)).toBe(0);
		expect(await clock.send(now + 3 * AGAIN_MS)).toBe(0);
	});

	it('notes someone who has stopped taking its messages', async () => {
		await on();
		db.queue.push({ did: BO, item: mention });
		net.next['chat.bsky.convo.sendMessage'] = [fail(400, 'NotFollowedBySender')];
		await clock.send(now);
		expect(db.people.get(BO)!.standing).toBe('follow');
	});

	it('does nothing without an account, and waits an hour for a schema without 006', async () => {
		const none = new MessageClock(db, quiet, { sender: null, check: async () => checked.bo });
		ask('bo', ['rooms']);
		expect(await none.asks(now)).toBeNull();
		db.missing = true;
		expect(await clock.asks(now)).toBeNull();
		db.missing = false;
		expect(await clock.asks(now + 1000)).toBeNull();
		expect(await clock.asks(now + MISSING_RETRY_MS)).toBe(1);
	});
});

describe('what the consumer and the site agree on, for messages', () => {
	it('has the same kinds', () => {
		expect([...MESSAGE_KINDS]).toEqual([...site.MESSAGE_KINDS]);
	});

	it('imports nothing from outside consumer/, which the droplet would not restart for', () => {
		for (const file of ['chat.ts', 'clock.ts', 'words.ts']) {
			expect(readFileSync(`consumer/lib/dm/${file}`, 'utf8')).not.toMatch(
				/#lib|\.\.\/\.\.\/\.\.\//
			);
		}
	});

	it('takes the account and its app password together or not at all', () => {
		const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'k' };
		expect(readConfig(env).sender).toBeNull();
		expect(readConfig({ ...env, DM_DID: SENDER, DM_APP_PASSWORD: ' a-b ' }).sender).toEqual({
			did: SENDER,
			password: 'a-b'
		});
		expect(() => readConfig({ ...env, DM_DID: SENDER })).toThrow(/both/);
		expect(() => readConfig({ ...env, DM_DID: 'news.example.com', DM_APP_PASSWORD: 'a' })).toThrow(
			/DID/
		);
	});
});
