import { describe, expect, it } from 'vitest';
import { pictureType } from './pictures.ts';

describe('pictureType', () => {
	it('gives back the types that are shown', () => {
		expect(pictureType('image/jpeg')).toBe('image/jpeg');
		expect(pictureType('image/png')).toBe('image/png');
		expect(pictureType('image/webp')).toBe('image/webp');
	});

	it('reads a type in upper case, or with parameters', () => {
		expect(pictureType('IMAGE/PNG')).toBe('image/png');
		expect(pictureType('image/jpeg; charset=utf-8')).toBe('image/jpeg');
	});

	it('gives null for any other type', () => {
		expect(pictureType('image/x-none')).toBeNull();
		expect(pictureType('image/')).toBeNull();
		expect(pictureType('text/plain')).toBeNull();
		expect(pictureType('')).toBeNull();
	});
});
