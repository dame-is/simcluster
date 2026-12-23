import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What the members were called and looked like, kept between visits: that
 * it comes back for whoever is signed in, and that none of it is kept again
 * once the group has said they are not a member. The browser's storage is a
 * stand-in.
 */

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';

const saved = vi.hoisted(() => ({ things: new Map<string, unknown>() }));
vi.mock('./saved.ts', () => ({
	readThing: async (did: string, name: string) => saved.things.get(`${did} ${name}`) ?? null,
	writeThing: async (did: string, name: string, value: unknown) =>
		void saved.things.set(`${did} ${name}`, value)
}));

const { known } = await import('./known.svelte.ts');

const KEY = `${ME} people`;
const face = (name: string) => ({ name, avatar: `https://pds.example/${name}.jpg` });

beforeEach(async () => {
	vi.useFakeTimers();
	saved.things.clear();
	await known.open(null);
});

afterEach(() => {
	vi.useRealTimers();
});

describe('what is known of the members', () => {
	it('comes back for whoever is signed in, and is kept a moment after more is learned', async () => {
		saved.things.set(KEY, { v: 1, handles: [[ADA, 'ada.example']], faces: [[ADA, face('Ada')]] });
		await known.open(ME);
		expect(known.any).toBe(true);
		expect(known.handle(ADA)).toBe('ada.example');
		expect(known.face(ADA)).toEqual(face('Ada'));

		known.learnFace(ME, face('Me'));
		vi.advanceTimersByTime(2_999);
		expect(saved.things.get(KEY)).toMatchObject({ faces: [[ADA, face('Ada')]] });
		vi.advanceTimersByTime(1);
		expect(saved.things.get(KEY)).toEqual({
			v: 1,
			handles: [[ADA, 'ada.example']],
			faces: [
				[ADA, face('Ada')],
				[ME, face('Me')]
			]
		});
	});

	it('is let go of when the group says they are not a member, and nothing is kept until they are one again', async () => {
		saved.things.set(KEY, { v: 1, handles: [[ADA, 'ada.example']], faces: [[ADA, face('Ada')]] });
		await known.open(ME);
		known.learnFace(ADA, face('Ada, later'));

		// The group says so: this is opened for nobody, and what was kept is cleared (./saved.ts).
		await known.open(null);
		saved.things.clear();
		expect(known.any).toBe(false);
		expect(known.handle(ADA)).toBeUndefined();
		expect(known.face(ADA)).toBeUndefined();
		// A face that was on its way from a member's server lands, and is not kept.
		known.learnFace(ADA, face('Ada, later still'));
		vi.advanceTimersByTime(10_000);
		expect(saved.things.has(KEY)).toBe(false);

		// A member again: what is learned from then on is kept, with nobody from before.
		await known.open(ME);
		known.learnFace(ME, face('Me'));
		vi.advanceTimersByTime(3_000);
		expect(saved.things.get(KEY)).toEqual({ v: 1, handles: [], faces: [[ME, face('Me')]] });
	});

	it('is let go of when they sign out', async () => {
		saved.things.set(KEY, { v: 1, handles: [[ADA, 'ada.example']], faces: [] });
		await known.open(ME);
		await known.open(null);
		expect(known.any).toBe(false);
	});
});
