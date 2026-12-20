/*
 * The map's tests were written for node:test with node:assert/strict. This
 * is that small surface on vitest's expect, so they run under the repo's
 * vitest config (which requires every test to make an assertion through
 * expect) with their bodies unchanged.
 */
import { expect } from 'vitest';
import graph from '../../../static/graph/simcluster.json?raw';
import portraits from '../../../static/graph/simcluster-portraits.json?raw';
import interactions from '../../../static/graph/simcluster-interactions.json?raw';

type Assert = {
	equal(actual: unknown, expected: unknown, message?: string): void;
	notEqual(actual: unknown, expected: unknown, message?: string): void;
	deepEqual(actual: unknown, expected: unknown, message?: string): void;
	/** Narrows, as node:assert's does. */
	ok(value: unknown, message?: string): asserts value;
	match(value: string, pattern: RegExp, message?: string): void;
	throws(fn: () => unknown, expected?: RegExp, message?: string): void;
};

const assert: Assert = {
	equal(actual, expected, message) {
		expect(actual, message).toBe(expected);
	},
	notEqual(actual, expected, message) {
		expect(actual, message).not.toBe(expected);
	},
	deepEqual(actual, expected, message) {
		expect(actual, message).toStrictEqual(expected);
	},
	ok(value, message) {
		expect(value, message).toBeTruthy();
	},
	match(value, pattern, message) {
		expect(value, message).toMatch(pattern);
	},
	throws(fn, expected, message) {
		if (expected) expect(fn, message).toThrow(expected);
		else expect(fn, message).toThrow();
	}
};

export default assert;

/**
 * The graph files the map ships (static/graph), as the tests read them:
 * through the bundler rather than node:fs, so the tests need no Node types.
 */
const FILES: Record<string, string> = {
	'simcluster.json': graph,
	'simcluster-portraits.json': portraits,
	'simcluster-interactions.json': interactions
};
export const readData = (name: string) => JSON.parse(FILES[name]);
