import { describe, expect, it } from 'vitest';
import { ROLE_MAX, rolesWorn } from './roles.ts';

describe('rolesWorn', () => {
	it('leaves out the role every member holds, and keeps the host’s order', () => {
		expect(rolesWorn(['member', 'admin', 'simcluster', 'group-a'])).toEqual([
			'admin',
			'simcluster',
			'group-a'
		]);
	});

	it('is empty for a plain member, and for no roles at all', () => {
		expect(rolesWorn(['member'])).toEqual([]);
		expect(rolesWorn([])).toEqual([]);
		expect(rolesWorn(null)).toEqual([]);
		expect(rolesWorn(undefined)).toEqual([]);
	});

	it('names each role once, without the space round it', () => {
		expect(rolesWorn(['admin', ' admin ', 'moderator', 'admin', ' member'])).toEqual([
			'admin',
			'moderator'
		]);
	});

	it('drops what is not a name', () => {
		expect(rolesWorn(['', '   ', 'admin', 7 as unknown as string])).toEqual(['admin']);
	});

	it('cuts a name that runs long', () => {
		const [long] = rolesWorn(['x'.repeat(200)]);
		expect(long).toHaveLength(ROLE_MAX);
		expect(long.endsWith('…')).toBe(true);
		expect(rolesWorn(['x'.repeat(ROLE_MAX)])).toEqual(['x'.repeat(ROLE_MAX)]);
	});
});
