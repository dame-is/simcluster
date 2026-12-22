import { beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import type { Directory, Member } from './members.ts';
import { mine } from './mine.svelte.ts';

/**
 * Finding your own entry in the list the Directory reads: found, not there,
 * and a list that could not be read. Each case signs in as someone new, since
 * what was found for one account is kept.
 */

const { loadDirectory } = vi.hoisted(() => ({ loadDirectory: vi.fn() }));
vi.mock('./load.ts', async (original) => ({
	...(await original<typeof import('./load.ts')>()),
	loadDirectory
}));

const member = (did: string) => ({ did, slug: 'someone', community: 'a' }) as unknown as Member;
const list = (...members: Member[]) =>
	({ members, communities: ['a', 'b'] }) as unknown as Directory;
/** Looked for, and the answer in. */
const looked = async () => {
	mine.look();
	await vi.waitFor(() => expect(mine.card).not.toBeUndefined());
};

beforeEach(() => {
	loadDirectory.mockReset();
	account.did = null;
});

describe('mine', () => {
	it('is not known until it has been looked for, and never for someone signed out', () => {
		expect(mine.card).toBeUndefined();
		mine.look();
		expect(loadDirectory).not.toHaveBeenCalled();

		account.did = 'did:plc:unasked';
		expect(mine.card).toBeUndefined();
	});

	it('finds your entry, with the list it is in, and reads the list once', async () => {
		const me = member('did:plc:listed');
		const directory = list(member('did:plc:other'), me);
		loadDirectory.mockResolvedValue(directory);
		account.did = 'did:plc:listed';

		await looked();
		expect(mine.card).toEqual({ directory, member: me });

		mine.look();
		expect(loadDirectory).toHaveBeenCalledTimes(1);
	});

	it('says so when the list does not hold you, and does not ask again', async () => {
		loadDirectory.mockResolvedValue(list(member('did:plc:other')));
		account.did = 'did:plc:unlisted';

		await looked();
		expect(mine.card).toBeNull();

		mine.look();
		expect(loadDirectory).toHaveBeenCalledTimes(1);
	});

	it('asks again after a list that could not be read', async () => {
		loadDirectory.mockRejectedValueOnce(new Error('offline'));
		account.did = 'did:plc:unlucky';

		await looked();
		expect(mine.card).toBeNull();

		const me = member('did:plc:unlucky');
		loadDirectory.mockResolvedValue(list(me));
		mine.look();
		await vi.waitFor(() => expect(mine.card?.member).toBe(me));
		expect(loadDirectory).toHaveBeenCalledTimes(2);
	});

	it('keeps what it found for one account from the next to sign in', async () => {
		loadDirectory.mockResolvedValue(list(member('did:plc:first')));
		account.did = 'did:plc:first';
		await looked();
		expect(mine.card).not.toBeNull();

		account.did = 'did:plc:second';
		expect(mine.card).toBeUndefined();
		await looked();
		expect(mine.card).toBeNull();
	});
});
