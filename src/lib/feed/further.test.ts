import { expect, it } from 'vitest';
import { further, MOST_EMPTY } from './further.ts';

const at = { more: false, status: 'live', exhausted: false, empty: 0 } as const;

it('draws what the list has before reading further back', () => {
	expect(further({ ...at, more: true })).toBe('draw');
	expect(further({ ...at, more: true, status: 'trouble' })).toBe('draw');
	expect(further(at)).toBe('read');
});

it('waits while Jetstream can’t be reached, and once it has nothing older', () => {
	expect(further({ ...at, status: 'trouble' })).toBe('wait');
	expect(further({ ...at, exhausted: true })).toBe('wait');
});

it('reads on past a few stretches that bring nothing, then waits to be asked', () => {
	expect(further({ ...at, empty: MOST_EMPTY - 1 })).toBe('read');
	expect(further({ ...at, empty: MOST_EMPTY })).toBe('wait');
});
