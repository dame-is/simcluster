import { render } from 'svelte/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { forge } from './forge.svelte.ts';
import Side from './Side.svelte';

/** What the panels beside the Tangled room say while its reads are out, and once they have failed. */

const side = () => render(Side, { props: { where: { view: 'front' } } }).body;
const bones = (body: string) => body.split('class="bone').length - 1;

beforeEach(() => {
	forge.status = 'ready';
	forge.open = null;
	forge.openDown = false;
	forge.recent = [];
});

describe('Side', () => {
	it('shows bones while the open issues are read', () => {
		expect(bones(side())).toBe(2);
		expect(side()).not.toContain('Try again');
	});

	it('says when the open issues didn’t come, with a way to ask again', () => {
		forge.openDown = true;
		expect(side()).toContain('Tangled isn’t sending them just now.');
		expect(side()).toContain('Try again');
		expect(bones(side())).toBe(0);
	});

	it('keeps the issues it has when a later read fails', () => {
		forge.open = [];
		forge.openDown = true;
		expect(side()).toContain('None open right now.');
		expect(side()).not.toContain('Try again');
	});

	it('shows no bones when the repository wasn’t found', () => {
		forge.status = 'failed';
		forge.recent = null;
		expect(bones(side())).toBe(0);
		expect(side()).toContain('Tangled isn’t answering just now.');
	});
});
