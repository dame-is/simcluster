import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bareWrites } from './where.ts';

/** The functions a migration creates without revoking them from everyone, by name or all together. */
function unrevoked(sql: string): string[] {
	const code = sql.replace(/--[^\n]*/g, '');
	return [...code.matchAll(/\bcreate\s+function\s+(simcluster\.\w+)/gi)]
		.filter(
			(m) =>
				!new RegExp(
					`\\brevoke\\s+(all|execute)\\s+on\\s+(all\\s+functions\\s+in\\s+schema\\s+simcluster|function\\s+${m[1]}\\s*\\([^)]*\\))\\s+from\\s+public\\b`,
					'i'
				).test(code.slice(m.index))
		)
		.map((m) => m[1]);
}

const migrations = readdirSync(new URL('.', import.meta.url)).filter((f) =>
	/^\d{3}_.*\.sql$/.test(f)
);

describe('updates and deletes without a where', () => {
	it.each(migrations)('%s has none, which Supabase would refuse', (file) => {
		expect(bareWrites(readFileSync(new URL(file, import.meta.url), 'utf8'))).toEqual([]);
	});

	it('finds one in a function, and says where it is', () => {
		const sql = `create function s.tick() returns void language sql as $$\n\tupdate s.status set at = now();\n$$;`;
		expect(bareWrites(sql)).toEqual([
			{ line: 2, in: 's.tick', text: 'update s.status set at = now' }
		]);
	});

	it("doesn't count a where in a subquery, a comment or a string", () => {
		expect(bareWrites('update t set n = (select 1 from u where u.id = 1);')).toHaveLength(1);
		expect(bareWrites('delete from t; -- where id')).toHaveLength(1);
		expect(bareWrites("update t set note = 'where; it is';")).toHaveLength(1);
	});

	it('leaves alone the ones that are fine', () => {
		expect(bareWrites('update only t as a set n = 1 from u where a.id = u.id;')).toEqual([]);
		expect(bareWrites('with gone as (delete from t where old) select 1;')).toEqual([]);
		expect(bareWrites('insert into t values (1) on conflict (id) do update set n = 2;')).toEqual(
			[]
		);
	});
});

describe('functions a migration creates', () => {
	it.each(migrations)('%s revokes each from everyone', (file) => {
		expect(unrevoked(readFileSync(new URL(file, import.meta.url), 'utf8'))).toEqual([]);
	});

	it('reads the revokes by name or all together, and not in a comment', () => {
		const made =
			'create function simcluster.a(n int) returns int language sql as $$ select n $$;\n' +
			'create function simcluster.b() returns int language sql as $$ select 1 $$;\n';
		expect(unrevoked(made)).toEqual(['simcluster.a', 'simcluster.b']);
		expect(
			unrevoked(
				`${made}revoke all on function simcluster.a(int) from public;\n-- revoke all on function simcluster.b() from public;`
			)
		).toEqual(['simcluster.b']);
		expect(
			unrevoked(`${made}revoke all on all functions in schema simcluster from public;`)
		).toEqual([]);
	});
});
