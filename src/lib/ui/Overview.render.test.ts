import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Standing } from '#lib/atproto/group.svelte.ts';
import { SITE_NAME } from '#lib/site.ts';
import Overview from './Overview.svelte';
import { display } from './screen.svelte.ts';

/**
 * What the site's mark opens before anything is typed: in a wide window,
 * and on a phone, where for whoever is signed in it is who they are as well.
 * Rendered here there is no window, so a phone's is asked for by hand.
 */

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://simcluster.net/chat') } }));
vi.mock('$app/state', () => ({ page }));

const DID = 'did:plc:someone';
const member: Standing = {
	member: true,
	confirmed: true,
	roles: ['member'],
	actions: [],
	labelSpaces: [],
	request: null
};

function signIn() {
	account.status = 'in';
	account.did = DID;
	group.standing = member;
	group.loadedFor = DID;
}

const drawn = () => render(Overview).body;

beforeEach(() => {
	account.status = 'out';
	account.did = null;
	group.standing = null;
	group.loadedFor = null;
});

afterEach(() => {
	display.phone = false;
});

describe('Overview', () => {
	it('is the site at a glance in a wide window, with your card and three ways under it', () => {
		signIn();
		const body = drawn();
		expect(body).toMatch(/<section class="you[ "]/);
		expect(body).toMatch(/<div class="acts[ "]/);
		expect(body).toMatch(/<section class="look[ "]/);
		// Every place, by name.
		expect(body).toContain('Go to');
		// The account menu's rows are your disc's there.
		expect(body).not.toContain('<span>Presence</span>');
	});

	it('is who you are on a phone, for whoever is signed in: the account menu, whole', () => {
		signIn();
		display.phone = true;
		const body = drawn();
		for (const row of ['Presence', 'Appearance', 'Settings', 'The group', 'Sign out'])
			expect(body).toContain(`<span>${row}</span>`);
		expect(body).toMatch(/<div class="band[ "]/);
		// Said once: the card, the group, signing out and how the site looks are not there twice.
		expect(body).not.toMatch(/<section class="you[ "]/);
		expect(body).not.toMatch(/<div class="acts[ "]/);
		expect(body).not.toMatch(/<section class="look[ "]/);
		expect(body.split('Sign out').length - 1).toBe(1);
		// The sheet has a way out of its own, beside the box, so the band has none.
		expect(body).not.toContain('popovertarget');
	});

	it('says what the site is after signing out there, and keeps the list the box works', () => {
		signIn();
		display.phone = true;
		const body = drawn();
		expect(body.indexOf('<span>Sign out</span>')).toBeLessThan(body.indexOf(SITE_NAME));
		expect(body).toContain('What is the simcluster?');
		const list = body.match(/aria-controls="([^"]+-list)"/)?.[1];
		expect(list).toBeDefined();
		expect(body).toContain(`id="${list}"`);
		expect(body).toMatch(/role="listbox"/);
		expect(body).toContain('placeholder="Search rooms and people"');
	});

	it('is as it was on a phone for a visitor: what the site is, signing in, and how it looks', () => {
		display.phone = true;
		const body = drawn();
		expect(body).toMatch(/<section class="you[ "]/);
		expect(body).toMatch(/<section class="look[ "]/);
		expect(body).toContain('Sign in');
		expect(body).not.toContain('<span>Sign out</span>');
		expect(body).not.toMatch(/<div class="band[ "]/);
	});
});
