import { describe, expect, it, vi } from 'vitest';
import { LINE_PICTURES } from '#lib/data/types.ts';

/**
 * The pictures chosen for a line (./tray.svelte.ts), with the making ready
 * of each stood in for, since that needs a canvas: what a line has room for,
 * what happens to them when they are sent, and what comes back when they
 * aren't.
 */

const prepared = vi.hoisted(() => ({ fail: null as string | null }));
vi.mock('#lib/bluesky/images.ts', () => ({
	MAX_ALT: 2000,
	prepareImage: async (file: Blob) => {
		if (prepared.fail) throw new Error(prepared.fail);
		return { blob: file, width: 40, height: 30 };
	}
}));

const { Tray } = await import('./tray.svelte.ts');

const file = (name = 'a') => new Blob([name], { type: 'image/png' });
const WORDS = { text: 'look', parent: null };

describe('Tray', () => {
	it('takes pictures as they are chosen, each with nothing said of it yet', async () => {
		const tray = new Tray();
		await tray.add([file('a'), file('b')]);
		expect(tray.chosen).toMatchObject([
			{ width: 40, height: 30, alt: '' },
			{ width: 40, height: 30, alt: '' }
		]);
		expect(tray.chosen[0].preview).toMatch(/^blob:/);
		expect(new Set(tray.chosen.map((p) => p.key)).size).toBe(2);
		expect(tray.reading).toBe(0);
		expect(tray.problem).toBeNull();
	});

	it('takes only as many as a line has room for, and says so', async () => {
		const tray = new Tray();
		await tray.add(Array.from({ length: LINE_PICTURES + 2 }, () => file()));
		expect(tray.chosen).toHaveLength(LINE_PICTURES);
		expect(tray.problem).toContain(`only the first ${LINE_PICTURES} were taken`);
		await tray.add([file()]);
		expect(tray.chosen).toHaveLength(LINE_PICTURES);
		expect(tray.problem).toContain('this one has them');
	});

	it('says whether it holds anything that only this tab has', async () => {
		const tray = new Tray();
		expect(tray.holds).toBe(false);
		await tray.add([file('a')]);
		expect(tray.holds).toBe(true);
		tray.drop(tray.chosen[0]);
		expect(tray.holds).toBe(false);
		// The words of a line whose pictures didn't upload, before the box has taken them back.
		tray.unsent = WORDS;
		expect(tray.holds).toBe(true);
		tray.clear();
		expect(tray.holds).toBe(false);
		tray.reading = 1;
		expect(tray.holds).toBe(true);
	});

	it('says why a picture could not be made ready, and keeps the rest', async () => {
		const tray = new Tray();
		await tray.add([file()]);
		prepared.fail = 'This browser can’t read HEIC pictures. Try a JPEG or PNG.';
		await tray.add([file()]);
		prepared.fail = null;
		expect(tray.chosen).toHaveLength(1);
		expect(tray.reading).toBe(0);
		expect(tray.problem).toContain('HEIC');
	});

	it('drops the warning with the last picture taken out', async () => {
		const tray = new Tray();
		await tray.add([file('a'), file('b')]);
		tray.warnings = ['nudity'];
		tray.drop(tray.chosen[0]);
		expect(tray.warnings).toEqual(['nudity']);
		tray.drop(tray.chosen[0]);
		expect(tray.chosen).toEqual([]);
		expect(tray.warnings).toEqual([]);
	});

	it('hands the pictures over with what was said of each, and empties once the line is written', async () => {
		const tray = new Tray();
		await tray.add([file('a')]);
		tray.describe(tray.chosen[0], 'a heron');
		tray.warnings = ['graphic-media'];
		let finish: (said: { id: string }) => void = () => {};
		const say = vi.fn(
			() => new Promise<{ id: string }>((done) => (finish = done))
		) as unknown as Parameters<typeof tray.send>[1];
		const sending = tray.send(WORDS, say);
		expect(tray.sending).toBe(true);
		// On their way: nothing more goes in, and none comes out.
		await tray.add([file('b')]);
		tray.drop(tray.chosen[0]);
		expect(tray.chosen).toHaveLength(1);
		const [pictures, warnings] = vi.mocked(say).mock.calls[0];
		expect(pictures).toMatchObject([{ width: 40, height: 30, alt: 'a heron' }]);
		expect(warnings).toEqual(['graphic-media']);
		finish({ id: 'did:plc:me/3abc' });
		await sending;
		expect(tray.sending).toBe(false);
		expect(tray.chosen).toEqual([]);
		expect(tray.warnings).toEqual([]);
		expect(tray.unsent).toBeNull();
	});

	it('keeps the pictures when they do not upload, says why, and holds the words for the box', async () => {
		const tray = new Tray();
		await tray.add([file('a')]);
		await tray.send(WORDS, async () => ({ problem: 'A picture didn’t upload.' }));
		expect(tray.sending).toBe(false);
		expect(tray.chosen).toHaveLength(1);
		expect(tray.problem).toBe('A picture didn’t upload.');
		expect(tray.unsent).toEqual(WORDS);
	});

	it('keeps them, too, when sending fails outright', async () => {
		const tray = new Tray();
		await tray.add([file('a')]);
		await tray.send(WORDS, async () => {
			throw new Error('offline');
		});
		expect(tray.chosen).toHaveLength(1);
		expect(tray.problem).toContain('didn’t send');
		expect(tray.unsent).toEqual(WORDS);
	});

	it('sends nothing while a picture is still being made ready, or when there are none', async () => {
		const tray = new Tray();
		const say = vi.fn(async () => ({ id: 'x' }));
		await tray.send(WORDS, say);
		tray.reading = 1;
		await tray.send(WORDS, say);
		expect(say).not.toHaveBeenCalled();
	});

	it('puts the pictures of a refused line back ahead of any chosen since, with their warning', async () => {
		const tray = new Tray();
		await tray.add([file('a')]);
		let refuse = () => {};
		await tray.send(WORDS, async (pictures, warnings, refused) => {
			refuse = refused;
			return { id: 'did:plc:me/3abc' };
		});
		expect(tray.chosen).toEqual([]);
		await tray.add(Array.from({ length: LINE_PICTURES }, () => file('later')));
		refuse();
		expect(tray.chosen).toHaveLength(LINE_PICTURES);
		expect(await tray.chosen[0].blob.text()).toBe('a');
		expect(await tray.chosen[1].blob.text()).toBe('later');
		expect(tray.problem).toContain('refused');
	});

	it('lets everything go when it is cleared', async () => {
		const tray = new Tray();
		await tray.add([file('a')]);
		tray.warnings = ['porn'];
		tray.unsent = WORDS;
		tray.clear();
		expect(tray).toMatchObject({ chosen: [], warnings: [], problem: null, unsent: null });
	});
});
