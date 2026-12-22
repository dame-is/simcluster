import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Issue } from './tangled.ts';

/** Signing out while an issue is being filed, with the filing itself stood in for. */

const account = vi.hoisted(() => ({ session: {} as object | null, status: 'in', filing: 'yes' }));
const fileIssue = vi.hoisted(() => vi.fn());
const forge = vi.hoisted(() => ({ enter: async () => ({}), filed: vi.fn() }));

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account }));
vi.mock('./file.ts', () => ({ fileIssue, problemWith: () => null }));
vi.mock('./forge.svelte.ts', () => ({ forge }));

import { filing } from './filing.svelte.ts';

beforeEach(() => {
	account.session = {};
	forge.filed.mockClear();
	filing.open('problem', '');
	filing.title = 'A title';
});

describe('signing out while an issue is being filed', () => {
	it('still says it was filed, and lists it', async () => {
		const issue = { key: 'one' } as Issue;
		fileIssue.mockImplementation(async () => {
			account.session = null;
			return issue;
		});
		await filing.file();
		expect(filing.status).toBe('filed');
		expect(filing.title).toBe('');
		expect(forge.filed).toHaveBeenCalledWith(issue);
	});

	it('gives the form back, with what was written, when it was not', async () => {
		fileIssue.mockImplementation(async () => {
			account.session = null;
			throw new Error('503');
		});
		await filing.file();
		expect(filing.status).toBe('writing');
		expect(filing.title).toBe('A title');
	});
});
