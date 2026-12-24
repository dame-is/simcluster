import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { group, type Standing } from '#lib/atproto/group.svelte.ts';
import { client } from '#lib/clients/client.svelte.ts';
import { mine } from '#lib/directory/mine.svelte.ts';
import YourCard from './YourCard.svelte';

/**
 * Your card in small: whole, as the overview shows it, and in the two halves
 * the account menu and the group's page take. Rendered here, it has not read
 * the Directory yet, so its band and the way to your profile are bones.
 * ./AccountMenu.render.test.ts has the chips and the lines for someone who
 * is not a member.
 */

const DID = 'did:plc:someone';
const member: Standing = {
	member: true,
	confirmed: true,
	roles: ['member', 'admin'],
	actions: [],
	labelSpaces: [],
	request: null
};
const card = (props: Record<string, unknown> = {}) => render(YourCard, { props }).body;

beforeEach(() => {
	account.status = 'in';
	account.did = DID;
	group.standing = member;
	group.loadedFor = DID;
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('YourCard', () => {
	it('is a band over your name and your chips, in a frame', () => {
		const body = card();
		expect(body).toMatch(/<div class="card frame[^"]*">\s*(<!--.*?-->)*\s*<div class="band/);
		expect(body.indexOf('class="band')).toBeLessThan(body.indexOf('class="rest'));
		expect(body).toContain('aria-label="What you are to the group"');
		expect(body).toContain('<span>Member</span>');
	});

	it('gives the band by itself, with what stands at its end', () => {
		const end = createRawSnippet(() => ({ render: () => '<b>the end</b>' }));
		const body = card({ part: 'band', children: end });
		expect(body).toContain('class="band');
		expect(body).toMatch(/<b>the end<\/b>(<!--.*?-->)*\s*<\/div>/);
		expect(body).not.toContain('frame');
		expect(body).not.toContain('What you are to the group');
	});

	it('gives your name and your chips by themselves', () => {
		const body = card({ part: 'face' });
		expect(body).not.toContain('class="band');
		expect(body).not.toContain('frame');
		expect(body).toContain('What you are to the group');
	});

	it('keeps a narrow column’s bone for the way to your profile as short as its arrow', () => {
		expect(card({ small: true })).toContain('--bone-w: 1em');
		expect(card()).toContain('--bone-w: 5.5em');
	});

	it('is a guest’s pass in small for a guest, with no bones to wait for in its band', () => {
		group.standing = { ...member, roles: ['member', 'guest', 'moderator'] };
		const body = card();
		const band = body.match(/<div class="band[\s\S]*?<\/div>/)![0];
		expect(band).toContain('data-guest');
		expect(band).toContain('Guest pass');
		expect(band).not.toContain('bone');
		// The seal says guest, once, and the other roles follow it.
		expect(body).toContain('<span>Guest</span>');
		expect(body).not.toContain('<span>Member</span>');
		expect(body.match(/<li class="pill[^"]*">guest</g)).toBeNull();
		expect(body).toMatch(/<li class="pill[^"]*">moderator</);
	});

	it('leads a guest the Directory does not list to their profile in the app, as it does anyone', () => {
		vi.spyOn(mine, 'card', 'get').mockReturnValue(null);
		group.standing = { ...member, roles: ['member', 'guest'] };
		const body = card();
		expect(body).toContain(`href="${client.profile(DID)}"`);
		expect(body).toContain(`Profile ${client.inApp}`);
		expect(body).not.toContain('/directory');
	});

	it('calls nobody a guest who is not in the group', () => {
		group.standing = { ...member, member: false, roles: ['guest'] };
		expect(card()).not.toContain('Guest');
	});

	it('is nothing for someone signed out', () => {
		account.status = 'out';
		account.did = null;
		expect(card()).not.toContain('<div');
	});
});
