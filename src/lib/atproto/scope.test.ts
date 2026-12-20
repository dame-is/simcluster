import { describe, expect, it } from 'vitest';
import { ALL_SCOPE, POST_SCOPE, SCOPE, SCOPES } from './config.ts';
import { grants, grantsPosting } from './scope.ts';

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
