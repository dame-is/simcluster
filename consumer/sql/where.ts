/**
 * Finds updates and deletes with no `where` in a migration.
 *
 * Supabase loads pg-safeupdate for the Data API's role, and it refuses
 * them, inside functions too. A plain local Postgres runs them happily, so
 * sql/test.sql can't tell; where.test.ts reads the files instead.
 */

export type BareWrite = {
	line: number;
	/** The function it is in, or null at the top level. */
	in: string | null;
	text: string;
};

export function bareWrites(sql: string): BareWrite[] {
	// Comments and strings blanked, keeping every offset and line.
	const code = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g, (s) =>
		s.replace(/[^\n]/g, ' ')
	);
	const functions = [...code.matchAll(/\bfunction\s+([\w.]+)\s*\(/gi)];
	const found: BareWrite[] = [];
	// "on conflict do update set" names no table, so it isn't one of these.
	const write =
		/\bupdate\s+(?:only\s+)?(?!set\b)[\w.]+(?:\s+(?:as\s+)?\w+)?\s+set\b|\bdelete\s+from\b/gi;
	for (const m of code.matchAll(write)) {
		// To the statement's end: a semicolon, or the bracket closing the CTE it is in.
		let depth = 0;
		let outer = '';
		for (let i = m.index; i < code.length; i++) {
			const c = code[i];
			if (c === '(') depth++;
			else if (c === ')') {
				if (--depth < 0) break;
			} else if (depth === 0) {
				if (c === ';') break;
				outer += c;
			}
		}
		// Only the statement's own where counts, not one in a subquery.
		if (/\bwhere\b/i.test(outer)) continue;
		found.push({
			line: code.slice(0, m.index).split('\n').length,
			in: functions.findLast((f) => f.index < m.index)?.[1] ?? null,
			text: outer.replace(/\s+/g, ' ').trim().slice(0, 100)
		});
	}
	return found;
}
