/**
 * Where a sign-in may come back to. Server only.
 */

/**
 * A path on the site, or null for anything that isn't one. Nothing absolute,
 * nothing starting `//` (another host), and no backslash, which some
 * parsers read as a slash: any of those would make every failed sign-in an
 * open redirect. The sign-in's own pages go back to the floor.
 */
export function returnPath(raw: string | null): string | null {
	if (!raw) return '/';
	if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
	if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
	if (raw.startsWith('/oauth') || raw.startsWith('/api/')) return '/';
	return raw;
}
