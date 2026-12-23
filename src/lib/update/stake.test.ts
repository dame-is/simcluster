import { describe, expect, it } from 'vitest';
import {
	anyWords,
	countWrites,
	filled,
	keepsWords,
	leaveAlone,
	partWay,
	wordsKept,
	writesUnderway
} from './stake.ts';

/* What loading the page again would lose. */

describe('words kept in the tab', () => {
	it('count wherever they are kept, once there is more than spaces in them', () => {
		const drafts = new Map<string, string>();
		keepsWords(() => anyWords(drafts.values()));
		keepsWords(() => false);
		expect(wordsKept()).toBe(false);
		drafts.set('main', '  \n');
		expect(wordsKept()).toBe(false);
		drafts.set('forum', 'half a thought');
		expect(wordsKept()).toBe(true);
	});
});

describe('writes on their way', () => {
	function server() {
		const answers: ((outcome: Response | Error) => void)[] = [];
		const session = {
			fetchHandler: (_path: string, _init?: RequestInit) =>
				new Promise<Response>((resolve, reject) =>
					answers.push((outcome) => (outcome instanceof Error ? reject(outcome) : resolve(outcome)))
				)
		};
		countWrites(session);
		return { session, answers };
	}

	it('count from being sent until they are answered', async () => {
		const { session, answers } = server();
		const one = session.fetchHandler('/xrpc/a', { method: 'POST' });
		const two = session.fetchHandler('/xrpc/b', { method: 'post' });
		answers[0](new Response('ok'));
		expect(await (await one).text()).toBe('ok');
		expect(writesUnderway()).toBe(true);

		answers[1](new Error('offline'));
		await expect(two).rejects.toThrow('offline');
		expect(writesUnderway()).toBe(false);
	});

	it('are not what is only read, and a sign-in used twice is counted once', async () => {
		const { session, answers } = server();
		countWrites(session);
		const read = session.fetchHandler('/xrpc/a', { method: 'GET' });
		expect(writesUnderway()).toBe(false);
		const written = session.fetchHandler('/xrpc/b', { method: 'POST' });
		expect(answers).toHaveLength(2);
		answers.forEach((answer) => answer(new Response()));
		await Promise.all([read, written]);
		expect(writesUnderway()).toBe(false);
	});
});

describe('the page', () => {
	it('has a field with words in it, but a search is soon typed again', () => {
		expect(filled({ type: 'text', value: 'A poll' })).toBe(true);
		expect(filled({ type: 'textarea', value: 'An answer' })).toBe(true);
		expect(filled({ type: 'file', value: 'C:\\fakepath\\cat.png' })).toBe(true);
		expect(filled({ type: 'text', value: ' ' })).toBe(false);
		expect(filled({ type: 'search', value: 'ada' })).toBe(false);
		expect(filled({ type: 'radio', value: 'voters' })).toBe(false);
	});

	it('has a place in it when a panel is part-way down, and none at either end', () => {
		const at = (scrollTop: number) => partWay({ scrollTop, scrollHeight: 3000, clientHeight: 600 });
		expect(at(1200)).toBe(true);
		for (const end of [0, 12, 2390, 2400]) expect(at(end)).toBe(false);
	});

	it('is left alone in a game and while a sign-in comes back', () => {
		for (const path of ['/arcade/typing', '/oauth/callback']) expect(leaveAlone(path)).toBe(true);
		for (const path of ['/', '/arcade', '/chat']) expect(leaveAlone(path)).toBe(false);
	});
});
