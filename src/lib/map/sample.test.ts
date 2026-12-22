/**
 * Reading a graph's portraits (sample.ts): what is kept for the visit, and
 * what is asked for again.
 */
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

/** A fresh copy of the loader, with each request answered by the next of `answers`. */
async function loader(...answers: Response[]) {
	const asked = vi.fn(async () => answers.shift()!);
	vi.stubGlobal('fetch', asked);
	const { loadPortraits } = await import('./sample.ts');
	return { asked, loadPortraits };
}

it('reads the portraits again after an error', async () => {
	const file = { sample: 'simcluster', gathered: '2026-12-14', days: 90, portraits: {} };
	const { asked, loadPortraits } = await loader(
		new Response('', { status: 503 }),
		new Response(JSON.stringify(file))
	);
	await expect(loadPortraits('simcluster')).rejects.toThrow('503');
	expect(await loadPortraits('simcluster')).toMatchObject(file);
	expect(asked).toHaveBeenCalledTimes(2);
});

it('keeps the answer that there is no such file', async () => {
	const { asked, loadPortraits } = await loader(new Response('', { status: 404 }));
	expect(await loadPortraits('simcluster')).toBeNull();
	expect(await loadPortraits('simcluster')).toBeNull();
	expect(asked).toHaveBeenCalledTimes(1);
});
