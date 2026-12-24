import { describe, expect, it } from 'vitest';
import type { Subject } from '#lib/atproto/moderation.ts';
import { counts, isNewSince } from '#lib/notifications/notes.ts';
import { waitingFrom, waitingNote } from './waiting.ts';

const T = Date.UTC(2026, 11, 23, 12);
const subject = (id: string, over: Partial<Subject> = {}): Subject => ({
	subject: `did:plc:${id}`,
	status: 'open',
	reports: 1,
	tags: [],
	created: T,
	updated: T,
	...over
});

describe('the reports waiting', () => {
	it('takes what members reported and nobody has resolved', () => {
		const list = waitingFrom([
			subject('a'),
			// Hidden or noted by a moderator, and reported by nobody.
			subject('b', { reports: 0 }),
			subject('c', { status: 'resolved' })
		]);
		expect(list).toEqual([{ subject: 'did:plc:a', reports: 1, at: T }]);
	});

	it('is news again when there is another report, and not when a moderator writes a note', () => {
		const first = waitingFrom([subject('a')]);
		expect(waitingFrom([subject('a', { updated: T + 500 })])).toEqual(first);
		const twice = waitingFrom([subject('a', { reports: 2, updated: T + 900 })], first);
		expect(twice[0].at).toBe(T + 900);
		const noted = waitingFrom([subject('a', { reports: 2, updated: T + 1200 })], twice);
		expect(noted[0].at).toBe(T + 900);
	});

	it('is one line that adds nothing to the bell, dated by the last, and goes to the back room', () => {
		expect(waitingNote([])).toBeNull();
		const one = waitingNote(waitingFrom([subject('a')]))!;
		expect(one.verb).toBe('Something has been reported');
		expect(one.href).toBe('/backroom');
		const two = waitingNote(waitingFrom([subject('a'), subject('b', { created: T + 5 })]))!;
		expect(two.verb).toBe('2 things have been reported');
		expect(two.id).toBe(one.id);
		expect(two.at).toBe(T + 5);
		expect(counts(two)).toBe(false);
		expect(isNewSince(two, T)).toBe(true);
		expect(isNewSince(two, T + 5)).toBe(false);
	});
});
