import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import MentionField from './MentionField.svelte';

/** The box as drawn: what it says of words that are too long. */

const drawn = (value: string, limit?: number) =>
	render(MentionField, { props: { id: 'box', value, limit } }).body;

describe('a box with a limit', () => {
	it('keeps every word, and says by how much they are over', () => {
		const body = drawn('x'.repeat(611), 600);
		expect(body).toContain('11 characters over');
		expect(body).toContain('x'.repeat(611));
		expect(body).toMatch(/aria-invalid="true"/);
		expect(body).toContain('aria-describedby="box-over"');
		expect(body).not.toContain('maxlength');
	});

	it('says nothing of words that fit', () => {
		const body = drawn('x'.repeat(600), 600);
		expect(body).not.toMatch(/ over</);
		expect(body).not.toContain('aria-invalid');
	});
});

it('counts bytes too, where a kind of record allows fewer', () => {
	const props = { id: 'box', value: '\u{1F642}'.repeat(100), limit: 2000 };
	expect(render(MentionField, { props }).body).not.toMatch(/ over</);
	const { body } = render(MentionField, { props: { ...props, limitBytes: 200 } });
	expect(body).toContain('50 characters over');
});

it('stops taking words at its length when it has no limit', () => {
	expect(drawn('hello')).toContain('maxlength="4000"');
});
