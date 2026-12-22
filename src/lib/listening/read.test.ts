import { afterEach, describe, expect, it, vi } from 'vitest';
import { hostOf, listPage } from './read.ts';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** Answer every request from `answers`, by its address, and refuse the rest. */
function serve(answers: Record<string, unknown>) {
	const asked: string[] = [];
	vi.stubGlobal('fetch', async (url: string) => {
		asked.push(url);
		const body = answers[url];
		return body ? Response.json(body) : new Response(null, { status: 503 });
	});
	return asked;
}

const document = (serviceEndpoint: string) => ({
	service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint }]
});

describe('hostOf, when Slingshot does not answer', () => {
	it('finds the host in the DID document, wherever the DID says that is', async () => {
		const asked = serve({
			'https://example.com/people/ann/did.json': document('https://pds.example.com/')
		});
		expect(await hostOf('did:web:example.com:people:ann')).toBe('https://pds.example.com');
		expect(asked[0]).toContain('resolveMiniDoc');
	});

	it('fails for an account with no host, and asks again next time', async () => {
		const did = 'did:web:example.org';
		serve({});
		await expect(hostOf(did)).rejects.toThrow('No host');
		serve({ 'https://example.org/.well-known/did.json': document('https://pds.example.org') });
		expect(await hostOf(did)).toBe('https://pds.example.org');
	});
});

describe('listPage', () => {
	it('gives up on a server that does not answer', async () => {
		const wait = new AbortController();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValue(wait.signal);
		vi.stubGlobal(
			'fetch',
			(_: string, init?: RequestInit) =>
				new Promise((_, reject) =>
					init?.signal?.addEventListener('abort', () => reject(new Error('timed out')))
				)
		);
		const page = listPage('https://pds.example.com', 'did:plc:ann', 'a.b.c', undefined);
		wait.abort();
		await expect(page).rejects.toThrow('timed out');
	});
});
