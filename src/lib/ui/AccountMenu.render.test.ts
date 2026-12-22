import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Standing } from '#lib/atproto/group.svelte.ts';
import { moderation } from '#lib/atproto/moderation.svelte.ts';
import AccountMenu from './AccountMenu.svelte';
import { display } from './screen.svelte.ts';

/**
 * What your disc opens, for a member, for someone signed in who is not one,
 * and signed out; on a phone and in a wide window. Rendered here, it has not
 * read the Directory yet, so the band at its head is bones.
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

	it('gives a member the way to hide, with the four lengths of time in one group', () => {
		signIn(standing(true, ['member']));
		const body = menu();
		const group = body.match(/<div class="spans[^>]*role="group"[\s\S]*?<\/div>\s*<\/div>/)?.[0];
		expect(group).toBeDefined();
		expect(group!.split('<button').length - 1).toBe(4);
		expect(group).toContain('Hide<span class="sr-only');
	});

	it('gives someone who is not a member no chips and no way to hide, and says why', () => {
		signIn(standing(false));
		const body = menu();
		expect(chips(body)).toEqual([]);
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
		expect(body).toMatch(/<button class="link[^>]*aria-expanded="false"/);
		expect(body).not.toContain('All settings');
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
