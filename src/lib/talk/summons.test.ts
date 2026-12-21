import { describe, expect, it } from 'vitest';
import type { Message } from '#lib/data/types.ts';
import { called, calls, SUMMON_WINDOW, waitingCalls } from './summons.ts';

describe('called', () => {
	it('finds the handles a line calls, each once, in lower case', () => {
		expect(
			called('@@Ada.example.com come and see, @@bo.bsky.social. Also @@ada.example.com!')
		).toEqual(['ada.example.com', 'bo.bsky.social']);
	});

	it('takes a call only where a mention could start, and not a plain mention', () => {
		expect(called('me@@ada.example.com')).toEqual([]);
		expect(called('@ada.example.com')).toEqual([]);
		expect(called('(@@ada.example.com)')).toEqual(['ada.example.com']);
		expect(called('@@ada')).toEqual([]);
		expect(called('@@@ada.example.com')).toEqual([]);
	});

	it('says whether a line calls someone', () => {
		expect(calls('hey @@Ada.Example.com', 'ada.example.com')).toBe(true);
		expect(calls('hey @ada.example.com', 'ada.example.com')).toBe(false);
		expect(calls('hey @@ada.example.com.au', 'ada.example.com')).toBe(false);
		expect(calls('hey @@ada.example.com', null)).toBe(false);
	});
});

describe('waitingCalls', () => {
	const NOW = Date.parse('2026-12-21T12:00:00Z');
	const me = { id: 'did:plc:me', handle: 'me.example.com' };
	const line = (id: string, by: string, text: string, ago: number): Message => ({
		id,
		by: { id: by, name: by },
		text,
		at: NOW - ago,
		channel: 'chat'
	});

	it('lists lines from others in the last ten minutes that call me and are not answered', () => {
		const lines = [
			line('old', 'did:plc:ada', '@@me.example.com', SUMMON_WINDOW + 1),
			line('mine', 'did:plc:me', '@@me.example.com', 1000),
			line('plain', 'did:plc:ada', '@me.example.com', 1000),
			line('answered', 'did:plc:ada', '@@me.example.com', 1000),
			line('yes', 'did:plc:bo', 'come here @@me.example.com', 2000)
		];
		expect(waitingCalls(lines, me, NOW, new Set(['answered'])).map((l) => l.id)).toEqual(['yes']);
		expect(waitingCalls(lines, { id: me.id, handle: null }, NOW)).toEqual([]);
	});

	it('takes no call from someone hidden from the member', () => {
		const muted = {
			...line('muted', 'did:plc:bo', '@@me.example.com', 1000),
			veil: 'mute' as const
		};
		expect(waitingCalls([muted], me, NOW)).toEqual([]);
	});

	it('finds calls in every room’s channel, each with its channel', () => {
		const lines = [
			{ ...line('forum', 'did:plc:ada', '@@me.example.com', 3000), channel: 'forum' as const },
			line('chat', 'did:plc:bo', '@@me.example.com', 2000)
		];
		expect(waitingCalls(lines, me, NOW).map((l) => [l.id, l.channel])).toEqual([
			['forum', 'forum'],
			['chat', 'chat']
		]);
	});
});
