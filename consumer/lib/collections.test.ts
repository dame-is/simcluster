import { describe, expect, it } from 'vitest';
import { matcher, readCollections } from './collections.ts';
import { addressOf } from './jetstream.ts';

describe('readCollections', () => {
	it('is Bluesky alone when unset', () => {
		expect(readCollections(undefined)).toEqual(['app.bsky.*']);
		expect(readCollections('  ')).toEqual(['app.bsky.*']);
	});

	it('trims, drops repeats and sorts, so the same list reads the same', () => {
		expect(readCollections(' fm.teal.* , app.bsky.*,fm.teal.*,sh.tangled.repo ')).toEqual([
			'app.bsky.*',
			'fm.teal.*',
			'sh.tangled.repo'
		]);
	});

	it('refuses what is not a collection name or prefix', () => {
		expect(() => readCollections('app.bsky.*,*')).toThrow(/not a collection name/);
		expect(() => readCollections('app.bsky.*,fm.teal')).not.toThrow();
		expect(() => readCollections('app.bsky.*,fm teal')).toThrow(/not a collection name/);
		expect(() => readCollections('app.bsky.*,fm.*.play')).toThrow(/not a collection name/);
	});

	it('needs follows and blocks, which the graph is built from', () => {
		expect(() => readCollections('app.bsky.feed.*')).toThrow(/has to include/);
		expect(
			readCollections('app.bsky.feed.*,app.bsky.graph.follow,app.bsky.graph.block')
		).toHaveLength(3);
		expect(readCollections('app.bsky.graph.*,app.bsky.feed.post')).toHaveLength(2);
	});
});

describe('matcher', () => {
	const wants = matcher(['app.bsky.*', 'sh.tangled.repo']);
	it('takes names and everything under a prefix', () => {
		expect(wants('app.bsky.feed.like')).toBe(true);
		expect(wants('app.bsky.actor.profile')).toBe(true);
		expect(wants('sh.tangled.repo')).toBe(true);
	});
	it('and nothing else', () => {
		expect(wants('fm.teal.alpha.feed.play')).toBe(false);
		expect(wants('sh.tangled.repo.issue')).toBe(false);
		expect(wants('app.bskyfoo.post')).toBe(false);
		expect(wants('chat.bsky.actor.declaration')).toBe(false);
	});
});

describe('the Jetstream address', () => {
	it('asks for the collections in the list', () => {
		const url = new URL(
			addressOf('host.example', ['did:plc:a'], null, ['app.bsky.*', 'fm.teal.*'])
		);
		expect(url.searchParams.getAll('collections')).toEqual(['app.bsky.*', 'fm.teal.*']);
		expect(url.searchParams.getAll('kinds')).toEqual(['commit', 'identity', 'account']);
	});
});
