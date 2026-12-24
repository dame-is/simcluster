import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Standing } from '#lib/atproto/group.svelte.ts';
import { moderation } from '#lib/atproto/moderation.svelte.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import AccountMenu from './AccountMenu.svelte';
import { display } from './screen.svelte.ts';

/**
 * What your disc opens, for a member, for someone signed in who is not one,
 * and signed out; on a phone and in a wide window; and as the overview holds
 * it on a phone, with no popover round it. Rendered here, it has not read
 * the Directory yet, so the band at its head is bones.
 */

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://simcluster.net/') } }));
vi.mock('$app/state', () => ({ page }));

const DID = 'did:plc:someone';
const standing = (member: boolean, roles: string[] = []): Standing => ({
	member,
	confirmed: member,
	roles,
	actions: [],
	labelSpaces: [],
	request: null
});
const menu = () =>
	render(AccountMenu, { props: { open: true, target: 'site-who', onpick: () => {} } }).body;
/** The row for your status and who sees where you are, from its button to the button's end. */
const presence = (body: string) =>
	body.match(/<button class="link[^>]*aria-controls="[^"]*-presence"[\s\S]*?<\/button>/)?.[0];
/** The chips under the name, in order. */
const chips = (body: string) =>
	[...body.matchAll(/<li class="pill[^"]*">(?:<svg[\s\S]*?<\/svg>)?\s*(?:<span>)?([^<]*)/g)].map(
		(found) => found[1].trim()
	);

function signIn(now: Standing | null) {
	account.status = 'in';
	account.did = DID;
	group.standing = now;
	group.loadedFor = DID;
}

beforeEach(() => {
	page.url = new URL('https://simcluster.net/');
	account.status = 'out';
	account.did = null;
	account.stale = false;
	group.standing = null;
	group.loadedFor = null;
	group.invites = [];
	settings.presence = 'shown';
	settings.presenceUntil = null;
	settings.status = null;
	settings.known = true;
});

afterEach(() => vi.restoreAllMocks());

describe('AccountMenu', () => {
	it('shows a member a seal and a chip for each role, and never the word member twice', () => {
		signIn(standing(true, ['member', 'admin', 'simcluster', 'group-a']));
		const body = menu();
		expect(chips(body)).toEqual(['Member', 'admin', 'simcluster', 'group-a']);
		expect(body).toContain('aria-label="What you are to the group"');
		expect(body).not.toContain('You are a member of');
	});

	it('shows a member with no other role the seal alone', () => {
		signIn(standing(true, ['member']));
		expect(chips(menu())).toEqual(['Member']);
	});

	it('writes a role out as words, whatever it holds', () => {
		signIn(standing(true, ['<img src=x onerror=alert(1)>']));
		const body = menu();
		expect(body).not.toContain('<img src=x');
		expect(body).toContain('&lt;img src=x onerror=alert(1)>');
	});

	it('gives a member a row for their status and who sees them, folded, first of the rows', () => {
		signIn(standing(true, ['member']));
		const body = menu();
		const row = presence(body);
		expect(row).toBeDefined();
		expect(row).toContain('aria-expanded="false"');
		expect(row).toContain('<span>Presence</span>');
		// The way to change them is under the row, and not there until it is unfolded.
		expect(body).not.toContain('role="group"');
		expect(body).not.toContain('Set a status');
		expect(body.indexOf('<span>Presence</span>')).toBeLessThan(
			body.indexOf('<span>Settings</span>')
		);
	});

	it('says on that row that members see you, and that you have no status', () => {
		signIn(standing(true, ['member']));
		const row = presence(menu())!;
		expect(row).toContain('<span class="sr-only">Shown to members</span>');
		expect(row).toMatch(/<span class="seen[^>]*aria-hidden="true">[\s\S]*?Shown\s*<\/span>/);
		expect(row).not.toContain('data-hidden');
		expect(row).toMatch(/data-none[^>]*>No status</);
	});

	it('wears your status on that row, written out as words', () => {
		signIn(standing(true, ['member']));
		settings.status = { emoji: '🌱', text: '<b>Tending</b> the garden', until: null };
		const row = presence(menu())!;
		expect(row).toContain('Shown to members · 🌱 &lt;b>Tending&lt;/b> the garden');
		expect(row).toMatch(/<span class="emoji[^"]*">🌱<\/span>/);
		expect(row).not.toContain('<b>Tending');
		expect(row).not.toContain('No status');
	});

	it('says when the hiding ends in place of a status nobody sees', () => {
		/** What the row wears after the pill, for the eye. */
		const worn = (row: string) =>
			row
				.match(
					/<span class="wears-name[^>]*aria-hidden="true">(<span[^>]*>until<\/span>[^<]*)</
				)?.[1]
				.replace(/<[^>]*>/g, '')
				.trim();
		signIn(standing(true, ['member']));
		settings.status = { emoji: '🌱', text: 'Tending the garden', until: null };
		settings.presence = 'hidden';
		settings.presenceUntil = Date.now() + 5 * 24 * 3600_000;
		const timed = presence(menu())!;
		expect(timed).toMatch(/<span class="seen[^>]*data-hidden[\s\S]*?Hidden\s*<\/span>/);
		expect(timed).not.toContain('Tending the garden');
		// Whole for anyone who has it read to them, and for the eye as short as it can be said.
		expect(timed).toMatch(/<span class="sr-only">Hidden until [^<]+ at [^<]+<\/span>/);
		expect(worn(timed)).toMatch(/^until \S.*$/);
		expect(worn(timed)).not.toContain(' at ');

		settings.presenceUntil = null;
		const always = presence(menu())!;
		expect(always).toContain('<span class="sr-only">Hidden</span>');
		expect(worn(always)).toBeUndefined();
		expect(always).not.toContain('Tending the garden');
	});

	it('shows you again on that row once the time is up', () => {
		signIn(standing(true, ['member']));
		settings.presence = 'hidden';
		settings.presenceUntil = Date.now() - 60_000;
		const row = presence(menu())!;
		expect(row).toContain('<span class="sr-only">Shown to members</span>');
		expect(row).not.toContain('data-hidden');
	});

	it('says it is still reading until the tab knows what was chosen last', () => {
		signIn(standing(true, ['member']));
		settings.known = false;
		const row = presence(menu())!;
		expect(row).toContain('<span class="sr-only">Reading your settings</span>');
		expect(row).not.toContain('No status');
	});

	it('gives someone who is not a member no chips and no row for presence, and says why', () => {
		signIn(standing(false));
		const body = menu();
		expect(chips(body)).toEqual([]);
		expect(presence(body)).toBeUndefined();
		expect(body).not.toContain('role="group"');
		expect(body).toContain('The members’ rooms open once you’re in the group.');
		expect(body).not.toContain('You have an invitation waiting.');
		expect(body).toContain('The group');
		expect(body).toContain('Sign out');
	});

	it('tells someone who is not a member of an invitation waiting', () => {
		signIn(standing(false));
		group.invites = [{ createdAt: '2026-12-20T00:00:00Z' }];
		expect(menu()).toContain('You have an invitation waiting.');
	});

	it('says so when the group could not be asked', () => {
		signIn(null);
		group.error = 'The group’s host didn’t answer.';
		const body = menu();
		expect(body).toContain('The group’s host didn’t answer.');
		expect(chips(body)).toEqual([]);
		group.error = null;
	});

	it('lists the back room only for whoever moderates', () => {
		signIn(standing(true, ['member']));
		expect(menu()).not.toContain('Back room');
		vi.spyOn(moderation, 'moderates', 'get').mockReturnValue(true);
		expect(menu()).toContain('Back room');
	});

	it('marks the row of the page that is open', () => {
		signIn(standing(true, ['member']));
		expect(menu()).not.toContain('aria-current');
		page.url = new URL('https://simcluster.net/settings/presence');
		const body = menu();
		expect(body.split('aria-current="page"').length - 1).toBe(1);
		expect(body).toMatch(/href="[^"]*\/settings"[^>]*aria-current="page"/);
	});

	it('has a row for how the site looks on a phone only, folded', () => {
		signIn(standing(true, ['member']));
		expect(menu()).not.toContain('Appearance');
		vi.spyOn(display, 'phone', 'get').mockReturnValue(true);
		const body = menu();
		expect(body).toContain('<span>Appearance</span>');
		expect(body).toMatch(
			/<button class="link[^>]*aria-expanded="false"[^>]*aria-controls="[^"]*-look"/
		);
		expect(body).not.toContain('All settings');
		// Under the row for presence, and over the places to go.
		expect(body.indexOf('<span>Presence</span>')).toBeLessThan(
			body.indexOf('<span>Appearance</span>')
		);
		expect(body.indexOf('<span>Appearance</span>')).toBeLessThan(
			body.indexOf('<span>Settings</span>')
		);
	});

	it('asks to sign in again when the sign-in allows less than the site asks for', () => {
		signIn(standing(true, ['member']));
		expect(menu()).not.toContain('Sign in again');
		account.stale = true;
		expect(menu()).toContain('Sign in again');
	});

	it('shows bones for the band until the Directory has been read', () => {
		signIn(standing(true, ['member']));
		const head = menu().match(/<div class="band[\s\S]*?<\/div>/)?.[0];
		expect(head).toBeDefined();
		expect(head!.split('class="bone').length - 1).toBe(3);
	});

	it('has the way to put its sheet away at the band’s end only when told which sheet it is in', () => {
		signIn(standing(true, ['member']));
		const inPopover = menu();
		expect(inPopover).toMatch(/popovertarget="site-who"[^>]*popovertargetaction="hide"/);
		const held = render(AccountMenu, { props: { open: true, onpick: () => {} } }).body;
		expect(held).not.toContain('popovertarget');
		expect(held).not.toContain('Close');
		// The band is there all the same.
		expect(held).toMatch(/<div class="band[ "]/);
	});

	it('puts what its holder adds last, after signing out, and has nothing there otherwise', () => {
		signIn(standing(true, ['member']));
		expect(menu()).not.toMatch(/class="after[ "]/);
		const more = createRawSnippet(() => ({ render: () => '<p>What the site is</p>' }));
		const body = render(AccountMenu, {
			props: { open: true, onpick: () => {}, children: more }
		}).body;
		expect(body).toMatch(/<div class="after[^>]*>[\s\S]*<p>What the site is<\/p>/);
		expect(body.indexOf('Sign out')).toBeLessThan(body.indexOf('What the site is'));
	});

	it('is the box for signing in while signed out, with how the site looks on a phone', () => {
		const wide = menu();
		expect(wide).toContain('data-signin');
		expect(wide).not.toContain('Sign out');
		expect(wide).not.toContain('Appearance');
		expect(chips(wide)).toEqual([]);
		vi.spyOn(display, 'phone', 'get').mockReturnValue(true);
		expect(menu()).toContain('<span>Appearance</span>');
	});
});
