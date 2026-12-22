import { expect, it, vi } from 'vitest';

/**
 * The Feed's state (./feed.svelte.ts), with the Directory's list and the
 * stretches it reads from Jetstream stood in for.
 */

const fake = vi.hoisted(() => ({ load: async (): Promise<unknown> => ({ members: [] }) }));

vi.mock('#lib/directory/load.ts', () => ({ loadDirectory: () => fake.load() }));
vi.mock('./jetstream.ts', () => ({
	Slice: class {
		start() {}
	}
}));

const { feed } = await import('./feed.svelte.ts');

it('says why while the accounts don’t load, and stops once they do', async () => {
	const works = fake.load;
	fake.load = () => Promise.reject(new Error('no'));
	await feed.enter();
	expect(feed.status).toBe('trouble');
	expect(feed.problem).toContain('list of accounts');

	fake.load = works;
	await feed.enter();
	expect(feed.status).toBe('catching-up');
	expect(feed.problem).toBeNull();
});
