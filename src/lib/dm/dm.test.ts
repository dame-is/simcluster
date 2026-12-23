import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REGISTER_METHOD } from '#lib/push/config.ts';

/** Reading the consumer's answers, and asking for messages against a pretend account and database. */

const fake = vi.hoisted(() => ({
	account: {
		did: 'did:plc:me' as string | null,
		pushing: 'yes' as 'yes' | 'no' | 'unknown',
		session: { did: 'did:plc:me' } as { did: string } | null,
		allowPushing: () => {},
		cannotPush: () => {}
	},
	settings: { roomMessages: false, set: (_: { roomMessages?: true | null }) => {} },
	proofs: [] as unknown[],
	refuse: false,
	asked: [] as { p_proof: string; p_kinds: string[] | null }[],
	from: 'news.example.com' as string | null,
	/** What dm_answer gives, in order, then null. */
	answers: [] as unknown[]
}));

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));
vi.mock('#lib/settings/settings.svelte.ts', () => ({ settings: fake.settings }));
vi.mock('#lib/atproto/xrpc.ts', () => {
	class XrpcError extends Error {
		status = 403;
		error = 'ScopeMissingError';
	}
	return {
		XrpcError,
		missingScope: (error: string) => error === 'ScopeMissingError',
		own: async (_session: unknown, _method: string, { query }: { query: unknown }) => {
			if (fake.refuse) throw new XrpcError();
			fake.proofs.push(query);
			return { token: 'a.b.c' };
		}
	};
});
vi.mock('#lib/push/registry.ts', () => ({
	call: async (fn: string, args: (typeof fake.asked)[number]) => {
		if (fn === 'dm_from') return fake.from;
		if (fn === 'dm_ask') {
			fake.asked.push(args);
			return 'ticket';
		}
		return fake.answers.shift() ?? null;
	}
}));

const { Messages } = await import('./dm.svelte.ts');
const { readAnswer, readHandle } = await import('./dm.ts');

describe('the consumer’s answers', () => {
	it('are read with care', () => {
		expect(readAnswer(null)).toBeNull();
		expect(readAnswer({ kinds: [] })).toEqual({ kinds: [], standing: 'new' });
		expect(readAnswer({ kinds: ['rooms', 'nonsense'], standing: 'follow' })).toEqual({
			kinds: ['rooms'],
			standing: 'follow'
		});
		expect(readAnswer({ kinds: ['rooms'], standing: 'odd' })).toMatchObject({ standing: 'new' });
		expect(readAnswer({ failed: 'later' })).toBe('failed');
		expect(readAnswer('yes')).toBe('failed');
	});

	it('name a sender only when it is a handle', () => {
		expect(readHandle('news.example.com')).toBe('news.example.com');
		expect(readHandle('news')).toBeNull();
		expect(readHandle('a.b/c')).toBeNull();
		expect(readHandle(null)).toBeNull();
	});
});

describe('asking for messages', () => {
	const kept = new Map<string, string>();

	beforeEach(() => {
		vi.useFakeTimers();
		kept.clear();
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		});
		fake.account.pushing = 'yes';
		fake.from = 'news.example.com';
		fake.refuse = false;
		fake.asked = [];
		fake.proofs = [];
		fake.answers = [];
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const finish = async (work: Promise<unknown>) => {
		await vi.advanceTimersByTimeAsync(60_000);
		await work;
	};

	it('looks at how things stand, with a proof and nothing chosen', async () => {
		fake.answers = [null, { kinds: ['rooms'], standing: 'ok' }];
		const messages = new Messages();
		await finish(messages.start('did:plc:me'));
		expect(messages.from).toBe('news.example.com');
		expect(fake.proofs[0]).toMatchObject({ lxm: REGISTER_METHOD });
		expect(fake.asked).toEqual([{ p_proof: 'a.b.c', p_kinds: null }]);
		expect(messages.now).toEqual({ kinds: ['rooms'], standing: 'ok' });
		expect(messages.busy).toBe(false);
	});

	it('keeps in their account whether they asked for everything in a room', async () => {
		const set = vi.spyOn(fake.settings, 'set');
		fake.answers = [{ kinds: ['mentions', 'room:chat', 'bluesky'], standing: 'ok' }];
		const messages = new Messages();
		await finish(messages.start('did:plc:me'));
		expect(messages.now!.kinds).toEqual(['mentions', 'room:chat']);
		expect(set.mock.calls).toEqual([[{ roomMessages: true }]]);
		fake.settings.roomMessages = true;
		fake.answers = [{ kinds: ['mentions'], standing: 'ok' }];
		await finish(messages.choose(['mentions']));
		expect(set.mock.calls[1]).toEqual([{ roomMessages: null }]);
		fake.settings.roomMessages = false;
	});

	it('asks nothing while none are being sent, or for a visitor', async () => {
		fake.from = null;
		const messages = new Messages();
		await finish(messages.start('did:plc:me'));
		await finish(messages.start(null));
		expect([messages.from, fake.asked.length]).toEqual([null, 0]);
	});

	it('says so when no answer comes', async () => {
		const messages = new Messages();
		await finish(messages.start('did:plc:me'));
		expect(messages.now).toBeNull();
		expect(messages.error).toMatch(/Try again/);
	});

	it('goes to their server first when their sign-in doesn’t allow it, and carries on after', async () => {
		fake.account.pushing = 'no';
		const allow = vi.spyOn(fake.account, 'allowPushing');
		const before = new Messages();
		await finish(before.start('did:plc:me'));
		expect(before.now).toEqual({ kinds: [], standing: 'new' });
		await finish(before.choose(['announcements']));
		expect(allow).toHaveBeenCalledOnce();
		expect(fake.asked).toHaveLength(0);

		fake.account.pushing = 'yes';
		fake.answers = [{ kinds: ['announcements'], standing: 'ok' }];
		const back = new Messages();
		await finish(back.start('did:plc:me'));
		expect(fake.asked).toEqual([{ p_proof: 'a.b.c', p_kinds: ['announcements'] }]);
		expect(kept.size).toBe(0);
	});

	it('keeps the choice when this device is what sends them to their server', async () => {
		const allow = vi.spyOn(fake.account, 'allowPushing');
		const before = new Messages();
		await finish(before.start('did:plc:me'));
		before.hold(['announcements']);
		expect(kept.size).toBe(0);
		fake.account.pushing = 'no';
		before.hold(['announcements']);
		expect(allow).not.toHaveBeenCalled();

		fake.account.pushing = 'yes';
		fake.asked.length = 0;
		fake.answers = [{ kinds: ['announcements'], standing: 'ok' }];
		await finish(new Messages().start('did:plc:me'));
		expect(fake.asked).toEqual([{ p_proof: 'a.b.c', p_kinds: ['announcements'] }]);
	});

	it('doesn’t turn them on for someone else who comes back in the same tab', async () => {
		kept.set(
			'simcluster:messages-chosen',
			JSON.stringify({ did: 'did:plc:other', kinds: ['rooms'] })
		);
		fake.answers = [{ kinds: [] }];
		await finish(new Messages().start('did:plc:me'));
		expect(fake.asked[0].p_kinds).toBeNull();
	});

	it('learns from a refusal that their server has to be asked', async () => {
		const cannot = vi.spyOn(fake.account, 'cannotPush');
		fake.refuse = true;
		const messages = new Messages();
		await finish(messages.start('did:plc:me'));
		expect(cannot).toHaveBeenCalledOnce();
		expect(messages.now).toEqual({ kinds: [], standing: 'new' });
		expect(messages.error).toBeNull();
	});
});
