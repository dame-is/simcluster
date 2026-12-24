import { describe, expect, it } from 'vitest';
import { placeFor } from '#lib/place.ts';
import { subroomById } from '#lib/rooms.ts';
import { shelfHref, shelfIn } from './group.ts';
import { tapeIn } from './link.ts';
import { BOARD, brought, onBoard } from './pages.ts';

const search = (href: string) => href.slice(href.indexOf('?'));

describe('Music’s two pages', () => {
	it('opens on the shelf', () => {
		expect(onBoard('')).toBe(false);
		expect(onBoard('?')).toBe(false);
		expect(onBoard('?channel=whiteboard')).toBe(false);
	});

	it('has the board a level down, at an address of its own', () => {
		expect(BOARD).toBe('/create/music?board');
		expect(onBoard(search(BOARD))).toBe(true);
		expect(onBoard('?board=')).toBe(true);
	});

	it('puts a tape that comes in the address on the board', () => {
		const shelf = search(shelfHref('did:plc:ada/3mabcdefghijk'));
		expect(shelfIn(shelf)).not.toBeNull();
		expect(onBoard(shelf)).toBe(true);
		expect(tapeIn('?tape=zAbC-_9')).not.toBeNull();
		expect(onBoard('?tape=zAbC-_9')).toBe(true);
	});

	it('says what tape an address brings, and that one it names can’t be read', () => {
		expect(brought('')).toBeNull();
		expect(brought(search(BOARD))).toBeNull();
		expect(brought('?tape=zAbC-_9')).toEqual({ is: 'link', text: 'zAbC-_9' });
		const id = 'did:plc:ada/3mabcdefghijk';
		expect(brought(search(shelfHref(id)))).toEqual({ is: 'shelf', id });
		expect(brought(`?tape=zAbC-_9&shelf=${encodeURIComponent(id)}`)).toEqual({
			is: 'link',
			text: 'zAbC-_9'
		});
		expect(brought('?tape=nonsense')).toEqual({ is: 'unread' });
		expect(brought('?tape=')).toEqual({ is: 'unread' });
		expect(brought('?shelf=did:plc:ada/not-a-key')).toEqual({ is: 'unread' });
	});

	it('gives the board a way up to the shelf, and the shelf a way up to Create', () => {
		const music = subroomById('music');
		expect(placeFor(music.path, search(BOARD)).up).toEqual({
			href: music.path,
			label: music.front
		});
		expect(music.front).toBe('The shelf');
		expect(placeFor(music.path).up).toEqual({ href: '/create', label: 'Create' });
	});
});
