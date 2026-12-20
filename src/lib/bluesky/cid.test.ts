import { describe, expect, it } from 'vitest';
import { cidFor } from './cid.ts';
import records from './fixtures/records.json' with { type: 'json' };

describe('cidFor', () => {
	// Posts with pictures and facets, a quote with pictures, a link card, and a reply.
	for (const [name, record] of Object.entries(records)) {
		it(`gives the CID the server gave: ${name}`, async () => {
			expect(await cidFor(record.value)).toBe(record.cid);
		});
	}

	it('changes when the record does', async () => {
		const { value } = records.replyFacets;
		expect(await cidFor({ ...value, text: value.text + '!' })).not.toBe(records.replyFacets.cid);
	});
});
