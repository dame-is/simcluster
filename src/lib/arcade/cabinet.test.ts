import { describe, expect, it } from 'vitest';
import { placeOn, yourLine } from './cabinet.ts';

const row = (id: string) => ({ by: { id, name: id } });
const board = [row('ada'), row('bo'), row('cy')];

describe('placeOn', () => {
	it('counts places from one, and gives the row', () => {
		expect(placeOn(board, 'ada')).toEqual({ place: 1, row: board[0] });
		expect(placeOn(board, 'cy')?.place).toBe(3);
	});

	it('is nothing for someone who is not on the board, or for nobody', () => {
		expect(placeOn(board, 'dee')).toBeNull();
		expect(placeOn(board, undefined)).toBeNull();
		expect(placeOn([], 'ada')).toBeNull();
	});
});

describe('yourLine', () => {
	it('says a member in front leads, and gives anyone else their score and place', () => {
		expect(yourLine({ place: 1, shown: '94.2%' }, 'all')).toBe('You lead');
		expect(yourLine({ place: 2, shown: '91.0%' }, 'all')).toBe('You 91.0%, 2nd');
		expect(yourLine({ place: 11, shown: '455 ms' }, 'week')).toBe('You 455 ms, 11th');
	});

	it('says a member with no score has not played', () => {
		expect(yourLine(null, 'all')).toBe('Not played yet');
	});

	it('names the way of playing that counts, where a game has several', () => {
		expect(yourLine(null, 'all', 'Sentences')).toBe('No Sentences score yet');
	});

	it('speaks only of the week when the boards count the week', () => {
		expect(yourLine(null, 'week')).toBe('No score this week');
		expect(yourLine(null, 'week', 'Sentences')).toBe('No score this week');
	});
});
