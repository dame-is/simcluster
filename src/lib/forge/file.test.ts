import { describe, expect, it } from 'vitest';
import { BODY_MAX, problemWith, ticketOf, TITLE_MAX } from './file.ts';

describe('an issue’s record', () => {
	const now = new Date('2026-12-21T08:00:00.000Z');

	it('is a Tangled ticket: a title, the words under it, open, and when', () => {
		expect(
			ticketOf({ title: '  The chat\n jumps ', body: 'On a phone.\r\nEvery time.\n' }, now)
		).toEqual({
			$type: 'org.tangled.track.ticket',
			title: { $type: 'org.tangled.markup.markdown#inline', text: 'The chat jumps' },
			body: { $type: 'org.tangled.markup.markdown', text: 'On a phone.\nEvery time.' },
			state: 'open',
			createdAt: '2026-12-21T08:00:00.000Z'
		});
	});

	it('leaves out empty words, which the knot refuses', () => {
		expect(ticketOf({ title: 'A title', body: '  \n ' }, now)).not.toHaveProperty('body');
	});

	it('has no target branch, which would make it a pull request', () => {
		expect(ticketOf({ title: 'A title', body: '' }, now)).not.toHaveProperty('targetBranch');
	});
});

describe('what stops a draft being filed', () => {
	it('wants a title', () => {
		expect(problemWith({ title: ' ', body: 'words' })).toBe('Give it a title.');
		expect(problemWith({ title: 'Fine', body: '' })).toBeNull();
	});

	it('holds to Tangled’s lengths, counted as a reader would', () => {
		expect(problemWith({ title: 'x'.repeat(TITLE_MAX), body: '' })).toBeNull();
		expect(problemWith({ title: 'x'.repeat(TITLE_MAX + 1), body: '' })).not.toBeNull();
		// One family emoji is one character to a reader, though several to JavaScript.
		expect(problemWith({ title: '👨‍👩‍👧'.repeat(TITLE_MAX), body: '' })).toBeNull();
		expect(problemWith({ title: 'ok', body: 'x'.repeat(BODY_MAX + 1) })).not.toBeNull();
	});
});
