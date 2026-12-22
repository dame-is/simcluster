/**
 * The first check on anything that comes from outside the site (a server's
 * answer, someone's record, a file): whether it is an object at all.
 */

/** Whether a value is an object with named fields. A list isn't one, and nor is null. */
export const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

export const obj = (value: unknown) => (isObject(value) ? value : null);
