import { describe, expect, it } from 'vitest';
import { PREFERRED_CLIENTS_NSID } from '#lib/clients/preferred-clients.ts';
import {
	ALL_SCOPE,
	ANNOUNCE_SCOPES,
	ANNOUNCEMENT,
	DECLARATION,
	DECLARE_SCOPES,
	NOTIFY_METHOD,
	NOTIFY_SCOPES,
	OPTOUT,
	OPTOUT_SCOPES,
	POST_SCOPE,
	SCOPE,
	SCOPES
} from './config.ts';
import {
	grants,
	grantsAnnouncing,
	grantsDeclaring,
	grantsNotifying,
	grantsOptingOut,
	grantsPosting,
	grantsRpc
} from './scope.ts';

describe('grants', () => {
	it('reads both ways of writing a repo permission', () => {
		expect(grants('atproto repo:app.bsky.feed.post', 'delete')).toBe(true);
		expect(grants('atproto repo?collection=app.bsky.feed.post&action=create', 'create')).toBe(true);
		expect(grants('atproto repo?collection=app.bsky.feed.post&action=create', 'update')).toBe(
			false
		);
		expect(grants('atproto repo:*?action=create&action=update', 'update')).toBe(true);
		expect(grants('atproto transition:generic', 'delete')).toBe(true);
	});

	it('is no for other collections and other resources', () => {
		expect(grants('atproto repo:app.bsky.feed.like', 'create')).toBe(false);
		expect(grants('atproto rpc:app.bsky.feed.post', 'create')).toBe(false);
	});
});

describe('grantsPosting', () => {
	it('is yes for what signing in to post asks for', () => {
		expect(grantsPosting(POST_SCOPE)).toBe(true);
	});

	it('is no for what signing in asks for', () => {
		expect(grantsPosting(SCOPE)).toBe(false);
		expect(grantsPosting('')).toBe(false);
		expect(grantsPosting(undefined)).toBe(false);
	});

	it('needs making, editing and deleting all three', () => {
		expect(grantsPosting('atproto repo:app.bsky.feed.post?action=create')).toBe(false);
		expect(
			grantsPosting('atproto repo:app.bsky.feed.post?action=create&action=update&action=delete')
		).toBe(true);
	});
});

describe('the scopes', () => {
	it('asks for posting only on top of what signing in asks for', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of SCOPES) expect(all).toContain(scope);
		expect(all).toContain('repo:app.bsky.feed.post');
		expect(all).toContain('blob:image/*');
		expect(SCOPE).not.toContain('app.bsky.feed.post');
	});
});

describe('grantsDeclaring', () => {
	it('is yes for what publishing asks for, on top of anything else', () => {
		expect(grantsDeclaring([SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(true);
		expect(grantsDeclaring([POST_SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(true);
		expect(grantsDeclaring('atproto transition:generic')).toBe(true);
	});

	it('is no without it, or with only one of making and replacing', () => {
		expect(grantsDeclaring(SCOPE)).toBe(false);
		expect(grantsDeclaring(POST_SCOPE)).toBe(false);
		expect(grantsDeclaring(`atproto repo:${DECLARATION}?action=create`)).toBe(false);
	});

	it('names the same record as Aturi’s helpers', () => {
		expect(DECLARATION).toBe(PREFERRED_CLIENTS_NSID);
	});
});

describe('the declaration permission', () => {
	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of DECLARE_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(DECLARATION);
		expect(POST_SCOPE).not.toContain(DECLARATION);
	});
});

describe('grantsRpc', () => {
	const APPVIEW = 'did:web:api.bsky.app#bsky_appview';

	it('reads both ways of writing an rpc permission, with the audience escaped or not', () => {
		expect(
			grantsRpc(
				`rpc:${NOTIFY_METHOD}?aud=did:web:api.bsky.app%23bsky_appview`,
				NOTIFY_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(grantsRpc(`rpc?lxm=${NOTIFY_METHOD}&aud=${APPVIEW}`, NOTIFY_METHOD, APPVIEW)).toBe(true);
		expect(
			grantsRpc(
				`rpc?lxm=${NOTIFY_METHOD}&aud=did:web:api.bsky.app%23bsky_appview`,
				NOTIFY_METHOD,
				APPVIEW
			)
		).toBe(true);
		expect(grantsRpc('rpc:*?aud=did:web:api.bsky.app%23bsky_appview', NOTIFY_METHOD, APPVIEW)).toBe(
			true
		);
		expect(grantsRpc(`rpc:${NOTIFY_METHOD}?aud=*`, NOTIFY_METHOD, APPVIEW)).toBe(true);
		expect(grantsRpc('transition:generic', NOTIFY_METHOD, APPVIEW)).toBe(true);
	});

	it('is no for another method, another service, or no audience', () => {
		expect(grantsRpc(`rpc:app.bsky.feed.getPosts?aud=*`, NOTIFY_METHOD, APPVIEW)).toBe(false);
		expect(
			grantsRpc(`rpc:${NOTIFY_METHOD}?aud=did:web:example.com%23x`, NOTIFY_METHOD, APPVIEW)
		).toBe(false);
		expect(grantsRpc(`rpc:${NOTIFY_METHOD}`, NOTIFY_METHOD, APPVIEW)).toBe(false);
		expect(grantsRpc(`repo:${NOTIFY_METHOD}`, NOTIFY_METHOD, APPVIEW)).toBe(false);
	});
});

describe('the permissions asked for when wanted', () => {
	it('are in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of [...ANNOUNCE_SCOPES, ...NOTIFY_SCOPES]) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(ANNOUNCEMENT);
		expect(SCOPE).not.toContain(NOTIFY_METHOD);
		expect(POST_SCOPE).not.toContain(ANNOUNCEMENT);
		expect(POST_SCOPE).not.toContain(NOTIFY_METHOD);
	});

	it('read as granted from what asking for them asks for, and not otherwise', () => {
		expect(grantsNotifying([SCOPE, ...NOTIFY_SCOPES].join(' '))).toBe(true);
		expect(grantsNotifying(POST_SCOPE)).toBe(false);
		expect(grantsAnnouncing([SCOPE, ...ANNOUNCE_SCOPES].join(' '))).toBe(true);
		expect(grantsAnnouncing(`atproto repo:${ANNOUNCEMENT}?action=create`)).toBe(false);
		expect(grantsAnnouncing(POST_SCOPE)).toBe(false);
	});
});

describe('the Crossings opt-out permission', () => {
	it('is yes for what opting out asks for, and no without it', () => {
		expect(grantsOptingOut([SCOPE, ...OPTOUT_SCOPES].join(' '))).toBe(true);
		expect(grantsOptingOut([SCOPE, ...DECLARE_SCOPES].join(' '))).toBe(false);
		expect(grantsOptingOut(`atproto repo:${OPTOUT}?action=create`)).toBe(false);
	});

	it('is in the client metadata, and never in signing in', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of OPTOUT_SCOPES) expect(all).toContain(scope);
		expect(SCOPE).not.toContain(OPTOUT);
		expect(POST_SCOPE).not.toContain(OPTOUT);
	});

	it('names the record the consumer watches for', async () => {
		const { OPTOUT: watched } = await import('../../../consumer/lib/collections.ts');
		expect(OPTOUT).toBe(watched);
	});
});
