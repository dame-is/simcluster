/**
 * The row that offers modules on the music board, as it is drawn: a cap for
 * each one the board offers, and none for a voice (./AddRow.svelte, `OFFERED`
 * in ./tape.ts).
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import AddRow from './AddRow.svelte';
import { OFFERED } from './tape.ts';

describe('AddRow', () => {
	const html = render(AddRow).body;

	it('has a cap for each module the board offers', () => {
		expect(html.match(/<button/g)).toHaveLength(OFFERED.length);
		for (const module of OFFERED) expect(html).toContain(`<strong>${module.name}</strong>`);
	});

	it('does not offer a voice', () => {
		expect(html).not.toContain('Voice');
		expect(html).not.toContain('microphone');
	});
});
