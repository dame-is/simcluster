import { afterEach, expect, it, vi } from 'vitest';
import { forge } from './forge.svelte.ts';

/** The front's figures, with Tangled and the knot stood in for. */

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it('says the knot is down when the latest changes fail, though it answers the rest', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const answers: Record<string, unknown> = {
		getRepoByName: { uri: 'at://did:plc:repo/sh.tangled.repo/one', knot: 'knot.example.com' },
		listLanguages: { languages: [{ name: 'Svelte', size: 1, percentage: 100 }] },
		getBranch: { name: 'main', hash: 'abc', totalCommits: 12 }
	};
	vi.stubGlobal('fetch', async (url: string) => {
		const body = answers[new URL(url).pathname.split('.').at(-1)!];
		if (!body) return new Response(null, { status: 503 });
		await new Promise((resolve) => setTimeout(resolve, 5));
		return Response.json(body);
	});
	await forge.enter();
	await vi.waitFor(() => expect(forge.languages).toHaveLength(1));
	await vi.waitFor(() => expect(forge.total).toBe(12));
	expect(forge.recent).toBeNull();
	expect(forge.knotDown).toBe(true);
});

it('says when only the list of open issues fails, and reads it again', async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	const ticket = {
		uri: 'at://did:plc:repo/org.tangled.track.ticket/one',
		state: 'open',
		value: { title: 'A problem', createdAt: '2026-12-20T00:00:00Z' }
	};
	const answers: Record<string, unknown> = {
		getRepoByName: { uri: 'at://did:plc:repo/sh.tangled.repo/one', knot: 'knot.example.com' },
		countIssues: { count: 1 }
	};
	vi.stubGlobal('fetch', async (url: string) => {
		const body = answers[new URL(url).pathname.split('.').at(-1)!];
		return body ? Response.json(body) : new Response(null, { status: 503 });
	});
	await forge.enter();
	forge.retry();
	await vi.waitFor(() => expect(forge.openDown).toBe(true));
	expect(forge.open).toBeNull();

	answers.listIssues = { items: [ticket] };
	forge.retry();
	expect(forge.openDown).toBe(false);
	await vi.waitFor(() => expect(forge.open?.map((i) => i.title)).toEqual(['A problem']));
});
