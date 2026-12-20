import { describe, expect, it } from 'vitest';
import { ALL_SCOPE, POST_SCOPE, SCOPE, SCOPES } from './config.ts';
import { grantsPosting } from './scope.ts';

describe('grantsPosting', () => {
	it('is yes for what signing in to post asks for', () => {
		expect(grantsPosting(POST_SCOPE)).toBe(true);
	});

	it('is no for what signing in asks for', () => {
		expect(grantsPosting(SCOPE)).toBe(false);
		expect(grantsPosting('')).toBe(false);
		expect(grantsPosting(undefined)).toBe(false);
	});

	it('reads both ways of writing a repo permission', () => {
		expect(grantsPosting('atproto repo:app.bsky.feed.post')).toBe(true);
		expect(grantsPosting('atproto repo?collection=app.bsky.feed.post&action=create')).toBe(true);
		expect(grantsPosting('atproto repo:*?action=create&action=update')).toBe(true);
		expect(grantsPosting('atproto transition:generic')).toBe(true);
	});

	it('is no for other collections, or without creating', () => {
		expect(grantsPosting('atproto repo:app.bsky.feed.like')).toBe(false);
		expect(grantsPosting('atproto repo:app.bsky.feed.post?action=delete')).toBe(false);
		expect(grantsPosting('atproto rpc:app.bsky.feed.post')).toBe(false);
	});
});

describe('the scopes', () => {
	it('asks for posting only on top of what signing in asks for', () => {
		const all = ALL_SCOPE.split(' ');
		for (const scope of SCOPES) expect(all).toContain(scope);
		expect(all).toContain('repo:app.bsky.feed.post?action=create');
		expect(all).toContain('blob:image/*');
		expect(SCOPE).not.toContain('app.bsky.feed.post');
	});
});
