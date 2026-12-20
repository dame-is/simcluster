import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFERENCES } from './config.ts';

/**
 * A person's settings space against a pretend host: the space library is
 * swapped for a fake that keeps one space and its one record in memory.
 */

const fake = vi.hoisted(() => {
	const state = {
		exists: false,
		record: null as Record<string, unknown> | null,
		calls: [] as string[],
		/** Another device makes the space between this one finding none and making it. */
		raceToMake: false
	};
	const refusal = (error: string, status = 400) =>
		Object.assign(new Error(error), { error, status });

	class SpaceClient {
		static openSpace() {
			return new SpaceClient();
		}
		static async createSpace(_agent: unknown, _schema: unknown, input: { policy: unknown }) {
			state.calls.push(`create ${JSON.stringify(input.policy)}`);
			if (state.exists || state.raceToMake) {
				state.exists = true;
				throw refusal('SpaceAlreadyExists');
			}
			state.exists = true;
			return new SpaceClient();
		}
		async getRecord(collection: string, rkey: string) {
			state.calls.push(`get ${collection} ${rkey}`);
			if (!state.exists) throw refusal('SpaceNotFound');
			if (!state.record) throw refusal('RecordNotFound');
			return { body: { value: state.record } };
		}
		async putRecord(record: Record<string, unknown>, rkey: string) {
			state.calls.push(`put ${String(record.$type)} ${rkey}`);
			if (!state.exists) throw refusal('SpaceNotFound');
			state.record = record;
			return {};
		}
	}
	const personalspace = {
		policy: { $build: () => ({ $type: 'com.atproto.personalspace.policy' }) }
	};
	return { state, SpaceClient, personalspace };
});

vi.mock('@atproto/lex-space', () => ({
	SpaceClient: fake.SpaceClient,
	personalspace: fake.personalspace
}));

const session = { did: 'did:plc:me' as const, fetchHandler: vi.fn() };

async function open() {
	const { SettingsSpace } = await import('./settings-space.ts');
	return new SettingsSpace(session);
}

beforeEach(() => {
	fake.state.exists = false;
	fake.state.record = null;
	fake.state.calls = [];
	fake.state.raceToMake = false;
});

describe('SettingsSpace', () => {
	it('reads nothing chosen when there is no space yet, or nothing in it', async () => {
		const space = await open();
		expect(await space.read()).toBeNull();
		fake.state.exists = true;
		expect(await space.read()).toBeNull();
	});

	it('makes a personal space the first time something is saved', async () => {
		const space = await open();
		await space.write({ theme: 'dark' }, Date.parse('2026-12-20T12:00:00Z'));
		expect(fake.state.calls).toEqual([
			`get ${PREFERENCES} self`,
			`put ${PREFERENCES} self`,
			'create {"$type":"com.atproto.personalspace.policy"}',
			`put ${PREFERENCES} self`
		]);
		expect(fake.state.record).toEqual({
			$type: PREFERENCES,
			theme: 'dark',
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});

	it('keeps what another device saved when saving something else', async () => {
		fake.state.exists = true;
		fake.state.record = { $type: PREFERENCES, palette: 'mono', updatedAt: '2026-12-01T00:00:00Z' };
		const space = await open();
		await space.write({ presence: 'hidden' });
		expect(fake.state.record).toMatchObject({ palette: 'mono', presence: 'hidden' });
		expect(fake.state.calls.filter((c) => c.startsWith('create'))).toEqual([]);
	});

	it('goes on when another device made the space a moment before', async () => {
		fake.state.raceToMake = true;
		const space = await open();
		await space.write({ theme: 'light' });
		expect(fake.state.record).toMatchObject({ theme: 'light' });
	});
});
