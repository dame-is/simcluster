import { describe, expect, it } from 'vitest';
import { REST_URL } from '#lib/simcluster/client.ts';
import {
	moveSubscription,
	PushServerError,
	readStanding,
	register,
	standing,
	unregister,
	type SubscriptionJson
} from './registry.ts';

const SUB: SubscriptionJson = {
	endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
	keys: { p256dh: 'B'.repeat(87), auth: 'secret-secret-12' }
};

/** A fetch that records what it was asked and answers as told. */
function fake(status: number, body: unknown) {
	const asked: { url: string; init: RequestInit }[] = [];
	const get = (async (url: string, init: RequestInit) => {
		asked.push({ url, init });
		return new Response(body === undefined ? null : JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { get, asked, args: () => JSON.parse(String(asked[0].init.body)) };
}

describe('keeping a subscription', () => {
	it('calls push_register with the endpoint, keys and kinds, in the consumer’s schema', async () => {
		const f = fake(200, { kinds: ['announcements'], did: null, checking: false, refused: null });
		const now = await register(SUB, ['announcements'], {}, f.get);
		expect(f.asked[0].url).toBe(`${REST_URL}/rpc/push_register`);
		const headers = f.asked[0].init.headers as Record<string, string>;
		expect(headers['Content-Profile']).toBe('simcluster');
		expect(headers.apikey).toBeTruthy();
		expect(f.args()).toEqual({
			p_endpoint: SUB.endpoint,
			p_p256dh: SUB.keys!.p256dh,
			p_auth: SUB.keys!.auth,
			p_kinds: ['announcements'],
			p_proof: null,
			p_untie: false
		});
		expect(now).toEqual({ kinds: ['announcements'], did: null, checking: false, refused: null });
	});

	it('passes a proof, or letting go, when asked', async () => {
		const f = fake(200, { kinds: ['bluesky'], did: null, checking: true, refused: null });
		await register(SUB, ['bluesky'], { proof: 'a.b.c' }, f.get);
		expect(f.args().p_proof).toBe('a.b.c');
		const g = fake(200, { kinds: [], did: null, checking: false, refused: null });
		await register(SUB, [], { untie: true }, g.get);
		expect(g.args().p_untie).toBe(true);
	});

	it('names only the endpoint and secret to read, forget or move one', async () => {
		const s = fake(200, null);
		expect(await standing(SUB, s.get)).toBeNull();
		expect(s.args()).toEqual({ p_endpoint: SUB.endpoint, p_auth: SUB.keys!.auth });
		const u = fake(204, undefined);
		await unregister(SUB, u.get);
		expect(u.asked[0].url).toBe(`${REST_URL}/rpc/push_unregister`);
		const m = fake(200, true);
		const next = { ...SUB, endpoint: 'https://fcm.googleapis.com/fcm/send/def' };
		expect(await moveSubscription(SUB, next, m.get)).toBe(true);
		expect(m.asked[0].url).toBe(`${REST_URL}/rpc/push_move`);
	});

	it('throws the database’s own words when it refuses', async () => {
		const f = fake(403, { message: 'That subscription is kept with another secret.' });
		const err = await register(SUB, [], {}, f.get).catch((e) => e);
		expect(err).toBeInstanceOf(PushServerError);
		expect(err.status).toBe(403);
		expect(err.message).toBe('That subscription is kept with another secret.');
	});

	it('won’t send a subscription with no keys', async () => {
		const f = fake(200, null);
		await expect(register({ endpoint: SUB.endpoint }, [], {}, f.get)).rejects.toThrow(TypeError);
		expect(f.asked).toHaveLength(0);
	});
});

describe('reading how a device stands', () => {
	it('takes only what is the right shape', () => {
		expect(readStanding(null)).toBeNull();
		expect(
			readStanding({ kinds: ['announcements', 3], did: 'nope', checking: 'yes', refused: 4 })
		).toEqual({
			kinds: ['announcements'],
			did: null,
			checking: false,
			refused: null
		});
		expect(
			readStanding({ kinds: [], did: 'did:plc:abc', checking: true, refused: 'expired' })
		).toEqual({
			kinds: [],
			did: 'did:plc:abc',
			checking: true,
			refused: 'expired'
		});
	});
});
