import { describe, expect, it } from 'vitest';
import { isEnvelope, open, randomToken, safeEqual, seal, sha256Hex } from './crypto.ts';

const KEY = 'ab'.repeat(32);
const OTHER = 'cd'.repeat(32);

describe('sealing', () => {
	it('opens what it sealed, and the seal hides it', () => {
		const value = { tokenSet: { access_token: 'secret-token' }, n: 1 };
		const sealed = seal(value, KEY);
		expect(isEnvelope(sealed)).toBe(true);
		expect(JSON.stringify(sealed)).not.toContain('secret-token');
		expect(open(sealed, KEY)).toEqual(value);
	});

	it('takes the key as base64 too', () => {
		const b64 = Buffer.from(KEY, 'hex').toString('base64');
		expect(open(seal('x', b64), KEY)).toBe('x');
	});

	it('refuses the wrong key, a changed seal, and anything unsealed', () => {
		const sealed = seal({ a: 1 }, KEY);
		expect(() => open(sealed, OTHER)).toThrow();
		const ct = Buffer.from(sealed.ct, 'base64');
		ct[0] ^= 1;
		expect(() => open({ ...sealed, ct: ct.toString('base64') }, KEY)).toThrow();
		expect(() => open({ a: 1 }, KEY)).toThrow(/not sealed/);
	});

	it('refuses a key that is not 32 bytes', () => {
		expect(() => seal('x', 'too-short')).toThrow(/32 bytes/);
	});
});

describe('tokens and hashes', () => {
	it('makes 32 random bytes as hex, different each time', () => {
		const a = randomToken();
		expect(a).toMatch(/^[0-9a-f]{64}$/);
		expect(randomToken()).not.toBe(a);
	});

	it('hashes as lowercase hex SHA-256', () => {
		expect(sha256Hex('abc')).toBe(
			'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
		);
	});

	it('compares secrets of any length', () => {
		expect(safeEqual('abc', 'abc')).toBe(true);
		expect(safeEqual('abc', 'abd')).toBe(false);
		expect(safeEqual('abc', 'abcd')).toBe(false);
	});
});
