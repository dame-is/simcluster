import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Standing } from '#lib/atproto/group.svelte.ts';
import Header from './Header.svelte';
import { display } from './screen.svelte.ts';

/**
 * Which buttons the site's tools have, and in what order: in a wide window
 * and in a phone's dock, signed in and out, in a room and on Home. Rendered
 * here there is no window, so a phone's is asked for by hand.
 */

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://simcluster.net/chat') } }));
vi.mock('$app/state', () => ({ page, navigating: { to: null } }));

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
const phone = () => (display.phone = true);

const drawn = () => render(Header).body;
/** The end of the tools for getting about: from where they start to where the buttons do. */
const lead = (body: string) =>
	body.slice(body.indexOf('<div class="lead'), body.indexOf('<div class="tools'));
/** The buttons: from where they start to the end of the strip they stand in. */
const tools = (body: string) =>
	body.slice(body.indexOf('<div class="tools'), body.indexOf('</header>'));
/** Where each of these is among the buttons, or -1. */
const at = (part: string, what: RegExp) => part.search(what);

const MARK = /<button class="mark[ "]/;
const WHO = /<button class="btn who[ "]/;
const AROUND = /<button class="btn around[ "]/;
const COMPOSE = /<button class="btn compose[ "]/;
const BELL = /<button class="btn bell[ "]/;
const ABOUT = /<a class="btn about[ "]/;

beforeEach(() => {
	page.url = new URL('https://simcluster.net/chat');
	account.status = 'out';
	account.did = null;
	group.standing = null;
	group.loadedFor = null;
});

afterEach(() => {
	display.phone = false;
});

describe('Header', () => {
	it('has the mark beside the way-finding and your disc last, in a wide window', () => {
		signIn();
		const body = drawn();
		expect(at(lead(body), MARK)).toBeGreaterThan(-1);
		expect(at(tools(body), MARK)).toBe(-1);
		const who = tools(body).slice(at(tools(body), WHO));
		expect(who).toContain('popovertarget="site-who"');
		expect(who).not.toContain('Sign in');
		// Nothing comes after it.
		expect(who.split('<button').length - 1).toBe(1);
		expect(body).toContain('simcluster: search and overview');
	});

	it('has no disc in a phone’s dock: the mark is last there, and says it is who you are', () => {
		signIn();
		phone();
		const body = drawn();
		expect(at(lead(body), MARK)).toBe(-1);
		const buttons = tools(body);
		expect(at(buttons, WHO)).toBe(-1);
		expect(buttons).not.toContain('popovertarget="site-who"');
		// Who is around, writing a post, the bell, then the mark.
		const order = [AROUND, COMPOSE, BELL, MARK].map((what) => at(buttons, what));
		expect(order.every((i) => i > -1)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(buttons.slice(order[3]).split('<button').length - 1).toBe(1);
		expect(body).toContain('simcluster: you, and search');
		expect(body).not.toContain('simcluster: search and overview');
	});

	it('has the mark in a phone’s dock on Home as well, where the count of who is around is not', () => {
		signIn();
		phone();
		page.url = new URL('https://simcluster.net/');
		const buttons = tools(drawn());
		expect(at(buttons, AROUND)).toBe(-1);
		expect(at(buttons, WHO)).toBe(-1);
		const order = [ABOUT, COMPOSE, BELL, MARK].map((what) => at(buttons, what));
		expect(order.every((i) => i > -1)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});

	it('keeps the button for signing in on a phone, before the mark', () => {
		phone();
		const body = drawn();
		const buttons = tools(body);
		const who = at(buttons, WHO);
		expect(who).toBeGreaterThan(-1);
		expect(buttons.slice(who)).toMatch(/data-out[\s\S]*?Sign in/);
		expect(at(buttons, MARK)).toBeGreaterThan(who);
		expect(at(buttons, COMPOSE)).toBe(-1);
		expect(body).toContain('simcluster: search and overview');
	});

	it('shows no bones for a disc on a phone while it finds out who is signed in', () => {
		account.status = 'starting';
		phone();
		const buttons = tools(drawn());
		expect(at(buttons, WHO)).toBe(-1);
		expect(buttons).not.toContain('class="bone');
		expect(at(buttons, MARK)).toBeGreaterThan(-1);
	});

	it('still holds the box for signing in on a phone, for whatever asks for it', () => {
		phone();
		const body = drawn();
		expect(body).toMatch(/<div id="site-who"[^>]*data-form/);
		expect(body.slice(body.indexOf('id="site-who"'))).toContain('data-signin');
	});
});
