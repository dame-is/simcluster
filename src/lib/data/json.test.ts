import { describe, expect, it } from 'vitest';
import { isObject, obj } from './json.ts';

describe('isObject and obj', () => {
	it('take an object with named fields, and nothing else', () => {
		const value = { uri: 'at://did:plc:a/b.c/1' };
		expect(isObject(value)).toBe(true);
		expect(isObject({})).toBe(true);
		expect(obj(value)).toBe(value);
		for (const other of [null, undefined, [], [value], 'text', '', 0, true]) {
			expect(isObject(other)).toBe(false);
			expect(obj(other)).toBeNull();
		}
	});
});
