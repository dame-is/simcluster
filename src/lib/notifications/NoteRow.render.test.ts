/** How a long announcement is folded in the list, seen in the markup (./NoteRow.svelte). */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENT_WHOLE } from './announcements.ts';
import NoteRow from './NoteRow.svelte';
import type { Note } from './notes.ts';

const announcement = (quote: string): Note => ({
	id: 'announcement at://did:plc:ada/net.simcluster.announcement/3a',
	source: 'announcement',
	kind: 'announcement',
	at: 0,
	who: [{ id: 'did:plc:ada', name: 'Ada' }],
	count: 1,
	verb: 'announced',
	quote,
	personal: true
});

describe('an announcement in the list', () => {
	it('is shown whole when it is short, with nothing to press', () => {
		const { body } = render(NoteRow, {
			props: { note: announcement('x'.repeat(ANNOUNCEMENT_WHOLE)) }
		});
		expect(body).not.toContain('data-folded');
		expect(body).not.toContain('<button');
	});

	it('is folded when it is long, with a button that says so and all its words still there', () => {
		const text = 'x'.repeat(ANNOUNCEMENT_WHOLE + 1);
		const { body } = render(NoteRow, { props: { note: announcement(text) } });
		expect(body).toContain('data-folded');
		expect(body).toMatch(/<button[^>]*aria-expanded="false"[^>]*>[^<]*(<!--.*?-->)*\s*Show all/s);
		expect(body).toContain(text);
	});
});
