import { expect, it, vi } from 'vitest';
import type { Change } from './timeline.ts';

/**
 * The Feed's state (./feed.svelte.ts), with the Directory's list and the
 * stretches it reads from Jetstream stood in for.
 */

type Stretch = {
	until: number | null;
	onChange: (change: Change) => void;
	onFloor: () => void;
	onSettled: (whole: boolean) => void;
};

const fake = vi.hoisted(() => ({
	load: async (): Promise<unknown> => ({ members: [{ did: 'did:plc:ada' }] }),
	/** Each stretch asked of Jetstream, the first of them live. */
	stretches: [] as unknown[]
}));
const last = () => fake.stretches.at(-1) as Stretch;

vi.mock('#lib/directory/load.ts', () => ({ loadDirectory: () => fake.load() }));
vi.mock('./jetstream.ts', () => ({
	Slice: class {
		constructor(options: unknown) {
			fake.stretches.push(options);
		}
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

it('counts the earlier stretches in a row that bring nothing to show', () => {
	vi.stubGlobal('requestAnimationFrame', () => 0);
	const post = (at: number): Change => {
		const uri = `at://did:plc:ada/app.bsky.feed.post/${at}`;
		return { kind: 'post', uri, did: 'did:plc:ada', at, reply: null };
	};
	last().onChange(post(Date.now()));
	last().onSettled(true);
	expect(feed.status).toBe('live');

	const read = (unasked: boolean, brings = false) => {
		const count = fake.stretches.length;
		feed.loadEarlier(unasked);
		expect(fake.stretches).toHaveLength(count + 1);
		const { until, onChange, onSettled } = last();
		if (brings) onChange(post(until! - 1000));
		onSettled(true);
		return feed.empty;
	};
	expect([read(true), read(true)]).toEqual([1, 2]);
	expect(read(true, true)).toBe(0);
	expect(feed.shown).toHaveLength(2);
	expect([read(true), read(true)]).toEqual([1, 2]);
	// One dated well before the stretch being read isn't something that stretch brought.
	last().onChange(post(feed.since! - 20 * 3_600_000));
	expect(read(true)).toBe(3);
	// Pressing for more starts the count again, and so does choosing something else.
	expect(read(false)).toBe(1);
	feed.choose({ replies: 'all' });
	expect(feed.empty).toBe(0);
});

it('leaves an earlier stretch that failed to be read again', () => {
	const { since, empty } = feed;
	feed.loadEarlier(true);
	last().onSettled(false);
	expect(feed).toMatchObject({ since, empty, earlier: null });
	expect(feed.problem).toContain('nothing older');
});

it('comes to the end of what Jetstream keeps only once that stretch is whole', () => {
	feed.loadEarlier(true);
	last().onFloor();
	expect(feed.exhausted).toBe(false);
	last().onSettled(false);
	expect(feed.exhausted).toBe(false);
	feed.loadEarlier(true);
	last().onFloor();
	last().onSettled(true);
	expect(feed.exhausted).toBe(true);
	vi.unstubAllGlobals();
});
