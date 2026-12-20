import { describe, expect, it } from 'vitest';
import { arrivalFor, seenKey, worthTelling, type Facts } from './arrival.ts';
import type { Standing } from './group.svelte.ts';

const standing = (over: Partial<Standing> = {}): Standing => ({
	member: false,
	confirmed: false,
	roles: [],
	actions: [],
	labelSpaces: [],
	request: null,
	...over
});

const facts = (over: Partial<Facts> = {}): Facts => ({
	access: { kind: 'outsider' },
	standing: standing(),
	invites: [],
	policy: 'invite',
	tier: null,
	joined: false,
	...over
});

const INVITE = { createdAt: '2026-12-20T10:00:00.000Z', message: 'Come on in' };

describe('arrivalFor', () => {
	it('waits while the sign-in or the group is being checked, and says nothing signed out', () => {
		expect(arrivalFor(facts({ access: { kind: 'checking', text: '' } })).kind).toBe('wait');
		expect(arrivalFor(facts({ access: { kind: 'out' } })).kind).toBe('none');
	});

	it('passes on why the group could not be asked', () => {
		expect(arrivalFor(facts({ access: { kind: 'unknown', error: 'No answer.' } }))).toEqual({
			kind: 'unknown',
			error: 'No answer.'
		});
	});

	it('has nothing to tell a member who has confirmed, and asks one who has not', () => {
		const member = { access: { kind: 'member' } } as const;
		expect(
			arrivalFor(facts({ ...member, standing: standing({ member: true, confirmed: true }) }))
		).toEqual({ kind: 'none' });
		expect(arrivalFor(facts({ ...member, standing: standing({ member: true }) }))).toEqual({
			kind: 'confirm'
		});
	});

	it('welcomes someone who joined from the screen, unless their confirmation is still missing', () => {
		const member = { access: { kind: 'member' }, joined: true } as const;
		expect(
			arrivalFor(facts({ ...member, standing: standing({ member: true, confirmed: true }) })).kind
		).toBe('joined');
		expect(arrivalFor(facts({ ...member, standing: standing({ member: true }) })).kind).toBe(
			'confirm'
		);
	});

	it('puts an invitation first, before a waiting request', () => {
		const request = { createdAt: '2026-12-19T10:00:00.000Z' };
		expect(arrivalFor(facts({ invites: [INVITE], standing: standing({ request }) }))).toEqual({
			kind: 'invited',
			invite: INVITE
		});
		expect(arrivalFor(facts({ standing: standing({ request }) }))).toEqual({
			kind: 'waiting',
			since: request.createdAt
		});
	});

	it('waits for the saved list before telling someone without an invitation, in an invite-only group', () => {
		expect(arrivalFor(facts({ tier: undefined })).kind).toBe('wait');
		expect(arrivalFor(facts({ tier: 'simfriends' }))).toEqual({
			kind: 'outsider',
			policy: 'invite',
			tier: 'simfriends'
		});
		expect(arrivalFor(facts({ tier: null }))).toEqual({
			kind: 'outsider',
			policy: 'invite',
			tier: null
		});
	});

	it('does not wait for the list where anyone may join or ask', () => {
		expect(arrivalFor(facts({ policy: 'open', tier: undefined }))).toEqual({
			kind: 'outsider',
			policy: 'open',
			tier: null
		});
	});
});

describe('worthTelling', () => {
	it('tells anything there is to tell after signing in', () => {
		for (const kind of ['confirm', 'waiting', 'unknown'] as const) {
			const arrival = arrivalFor(
				kind === 'confirm'
					? facts({ access: { kind: 'member' }, standing: standing({ member: true }) })
					: kind === 'waiting'
						? facts({ standing: standing({ request: { createdAt: INVITE.createdAt } }) })
						: facts({ access: { kind: 'unknown', error: 'x' } })
			);
			expect(worthTelling(arrival, true, false)).toBe(true);
		}
		expect(worthTelling({ kind: 'outsider', policy: 'invite', tier: null }, true, false)).toBe(
			true
		);
	});

	it('never opens for nothing, or while it is still finding out', () => {
		for (const kind of ['wait', 'none'] as const) {
			expect(worthTelling({ kind }, true, false)).toBe(false);
		}
	});

	it('welcomes someone who has just joined, wherever they joined from', () => {
		expect(worthTelling({ kind: 'joined' }, false, false)).toBe(true);
		expect(worthTelling({ kind: 'joined' }, true, false)).toBe(true);
	});

	it('opens for someone already signed in only for what waits on them and was not put away', () => {
		const invited = { kind: 'invited', invite: INVITE } as const;
		expect(worthTelling(invited, false, false)).toBe(true);
		expect(worthTelling(invited, false, true)).toBe(false);
		expect(worthTelling({ kind: 'outsider', policy: 'invite', tier: null }, false, false)).toBe(
			false
		);
	});
});

describe('seenKey', () => {
	it('names an invitation by when it was sent, so a new one is told again', () => {
		const key = seenKey({ kind: 'invited', invite: INVITE }, 'did:plc:me');
		expect(key).toBe('invite:did:plc:me:2026-12-20T10:00:00.000Z');
		expect(
			seenKey({ kind: 'invited', invite: { createdAt: '2027-01-01T00:00:00Z' } }, 'did:plc:me')
		).not.toBe(key);
		expect(seenKey({ kind: 'outsider', policy: 'invite', tier: null }, 'did:plc:me')).toBeNull();
	});
});
