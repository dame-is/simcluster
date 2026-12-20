import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bareWrites } from './where.ts';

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
