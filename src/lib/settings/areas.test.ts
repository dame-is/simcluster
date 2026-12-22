import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '#lib/keys/actions.ts';
import { placeFor } from '#lib/place.ts';
import {
	appearanceSaid,
	areaById,
	areaFor,
	AREAS,
	blocksSaid,
	keptSaid,
	linksSaid,
	notificationsSaid,
	presenceSaid,
	roomsSaid,
	SETTINGS_PATH,
	shortcutsSaid,
	warningsSaid
} from './areas.ts';

const routes = fileURLToPath(new URL('../../routes', import.meta.url));

describe('the areas of Settings', () => {
	it('each have an id, an address and a name of their own, under Settings', () => {
		for (const key of ['id', 'path', 'name'] as const) {
			const said = AREAS.map((area) => area[key]);
			expect(new Set(said).size, key).toBe(said.length);
		}
		for (const area of AREAS) {
			expect(area.path, area.id).toBe(`${SETTINGS_PATH}/${area.id}`);
			expect(area.about.endsWith('.'), area.id).toBe(true);
		}
	});

	it('each have a page', () => {
		for (const area of AREAS) {
			expect(existsSync(`${routes}${area.path}/+page.svelte`), area.path).toBe(true);
		}
	});

	it('are each a level below Settings, by the name the list gives them', () => {
		for (const area of AREAS) {
			expect(placeFor(area.path), area.path).toEqual({
				room: null,
				name: area.name,
				up: { href: SETTINGS_PATH, label: 'Settings' }
			});
		}
	});

	it('each have a shortcut that goes to them, and the two older ones keep their ids', () => {
		const go = new Map(
			ACTIONS.filter((action) => action.group === 'go').map((action) => [action.path, action.id])
		);
		for (const area of AREAS) expect(go.has(area.path), area.path).toBe(true);
		// People's own keys are stored under these, from before the other areas had pages.
		expect(go.get('/settings/rooms')).toBe('go-rooms-page');
		expect(go.get('/settings/shortcuts')).toBe('go-shortcuts-page');
	});

	it('are found by their id and by a page’s address', () => {
		expect(areaById('blocks').name).toBe('Blocks and mutes');
		expect(areaFor('/settings/appearance')?.id).toBe('appearance');
		expect(areaFor('/settings/appearance/')?.id).toBe('appearance');
		expect(areaFor('/settings')).toBeUndefined();
		expect(areaFor('/')).toBeUndefined();
		expect(areaFor('/chat')).toBeUndefined();
	});
});

describe('what each area says of itself', () => {
	it('presence says whether members see them, and their status while they do', () => {
		expect(presenceSaid({ hidden: false })).toBe('Shown to members');
		expect(presenceSaid({ hidden: false, status: '🌱 Repotting' })).toBe(
			'Shown to members · 🌱 Repotting'
		);
		expect(presenceSaid({ hidden: true })).toBe('Hidden');
		expect(presenceSaid({ hidden: true, until: '4:12 PM' })).toBe('Hidden until 4:12 PM');
	});

	it('presence leaves a status out while they are hidden, since nobody sees it', () => {
		expect(presenceSaid({ hidden: true, until: '4:12 PM', status: '🌱 Repotting' })).toBe(
			'Hidden until 4:12 PM'
		);
	});

	it('blocks and mutes says what becomes of the people they mute', () => {
		expect(blocksSaid('hide')).toBe('Muted people hidden');
		expect(blocksSaid('show')).toBe('Muted people shown');
	});

	it('content warnings says everything is covered until their Bluesky choices are read', () => {
		expect(warningsSaid(false, 'unknown', false, false)).toBe('Everything covered');
		expect(warningsSaid(true, 'no', false, false)).toBe('Everything covered');
		expect(warningsSaid(true, 'yes', true, false)).toBe('As on Bluesky');
		expect(warningsSaid(true, 'yes', false, true)).toBe('Everything covered, for now');
	});

	it('content warnings says nothing while the choices are being read', () => {
		expect(warningsSaid(true, 'yes', false, false)).toBeNull();
		expect(warningsSaid(true, 'unknown', false, false)).toBeNull();
	});

	it('notifications says nothing until the device has been looked at', () => {
		expect(notificationsSaid('unknown', 'yes')).toBeNull();
	});

	it('notifications says why they can’t be had before it says they are off', () => {
		expect(notificationsSaid('unavailable', 'unset')).toBe('Not set up yet');
		expect(notificationsSaid('unavailable', 'install')).toBe('From your Home Screen only');
		expect(notificationsSaid('unavailable', 'unsupported')).toBe('Not in this browser');
		expect(notificationsSaid('blocked', 'yes')).toBe('Blocked in this browser');
		expect(notificationsSaid('on', 'yes')).toBe('On for this device');
		expect(notificationsSaid('off', 'yes')).toBe('Off on this device');
	});

	it('rooms says what isn’t watched, and nothing more when everything is', () => {
		expect(roomsSaid(0, 0, true)).toBe('Every room watched');
		expect(roomsSaid(1, 2, true)).toBe('2 muted, 1 only counted');
		expect(roomsSaid(1, 0, false)).toBe('1 only counted, pointers off');
		expect(roomsSaid(0, 0, false)).toBe('Pointers off');
	});

	it('appearance names the palette, then light or dark', () => {
		expect(appearanceSaid('Riso', 'System')).toBe('Riso · system');
	});

	it('keyboard shortcuts says which are on, and how many keys were changed', () => {
		expect(shortcutsSaid('all', 0, '⌘')).toBe('On');
		expect(shortcutsSaid('held', 0, '⌘')).toBe('Only with ⌘');
		expect(shortcutsSaid('held', 0, 'Ctrl')).toBe('Only with Ctrl');
		expect(shortcutsSaid('off', 0, 'Ctrl')).toBe('Off');
		expect(shortcutsSaid('all', 3, 'Ctrl')).toBe('On · 3 changed');
	});

	it('links names the app, or says the site asks', () => {
		expect(linksSaid('Bluesky')).toBe('Open in Bluesky');
		expect(linksSaid(null)).toBe('Ask each time');
	});

	it('says where the settings are kept, and nothing while the account is read', () => {
		expect(keptSaid(false, 'local')).toBe('This browser');
		expect(keptSaid(true, 'reading')).toBeNull();
		expect(keptSaid(true, 'synced')).toBe('Your account');
		expect(keptSaid(true, 'saving')).toBe('Your account');
		expect(keptSaid(true, 'unsupported')).toBe('This browser');
		expect(keptSaid(true, 'denied')).toBe('This browser, for now');
		expect(keptSaid(true, 'error')).toBe('This browser, for now');
	});
});
