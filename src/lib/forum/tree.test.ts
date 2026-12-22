import { describe, expect, it } from 'vitest';
import type { Reply } from '#lib/data/types.ts';
import { allIds, anchorOf, DEEPEST, idOfAnchor, pathTo, replyTree, type TreeNode } from './tree.ts';

const ADA = { id: 'did:plc:ada', name: 'Ada' };
let clock = 0;
const reply = (id: string, parent: string | null = null): Reply => ({
	id,
	thread: 'did:plc:ada/t1',
	parent,
	body: id,
	by: ADA,
	at: ++clock
});

/** The tree as nested ids, a stand-in for a gone reply marked with a star. */
const shape = (nodes: TreeNode[]): unknown[] =>
	nodes.map((n) => {
		const name = n.reply ? n.id : `*${n.id}`;
		return n.children.length ? [name, shape(n.children)] : name;
	});

describe('replyTree', () => {
	it('puts each reply under the one it answers, oldest first at every level', () => {
		const tree = replyTree([
			reply('a'),
			reply('b'),
			reply('a1', 'a'),
			reply('a2', 'a'),
			reply('a1x', 'a1'),
			reply('c')
		]);
		expect(shape(tree)).toEqual([['a', [['a1', ['a1x']], 'a2']], 'b', 'c']);
	});

	it('counts the replies under each one, at every depth', () => {
		const [a] = replyTree([reply('a'), reply('a1', 'a'), reply('a1x', 'a1'), reply('a2', 'a')]);
		expect(a.under).toBe(3);
		expect(a.children.map((c) => c.under)).toEqual([1, 0]);
	});

	it('reads replies written before nesting, with no parent, as replies to the thread', () => {
		expect(shape(replyTree([reply('a'), reply('b')]))).toEqual(['a', 'b']);
	});

	it('keeps the replies to a gone reply together under a stand-in, where the first of them came', () => {
		const tree = replyTree([reply('a'), reply('x1', 'gone'), reply('b'), reply('x2', 'gone')]);
		expect(shape(tree)).toEqual(['a', ['*gone', ['x1', 'x2']], 'b']);
		// A stand-in is not a reply, so it is not counted.
		expect(tree[1].reply).toBeNull();
		expect(tree[1].under).toBe(2);
	});

	it('cuts replies that answer each other in a ring at the oldest, which goes to the top', () => {
		const tree = replyTree([reply('a'), reply('p', 'q'), reply('q', 'p'), reply('r', 'q')]);
		expect(shape(tree)).toEqual(['a', ['p', [['q', ['r']]]]]);
		expect(allIds(tree).sort()).toEqual(['a', 'p', 'q', 'r']);
	});

	it('puts a reply that names itself at the top', () => {
		expect(shape(replyTree([reply('a', 'a')]))).toEqual(['a']);
	});

	it('shows every reply exactly once', () => {
		const replies = [
			reply('a'),
			reply('b', 'a'),
			reply('c', 'b'),
			reply('d', 'zzz'),
			reply('e', 'f'),
			reply('f', 'e'),
			reply('g', 'g')
		];
		const ids = allIds(replyTree(replies)).filter((id) => id !== 'zzz');
		expect(ids.sort()).toEqual(replies.map((r) => r.id).sort());
	});

	it('lists what is past the deepest level under the last reply before it, oldest first', () => {
		const long = DEEPEST + 50;
		const chain = Array.from({ length: long }, (_, i) => reply(`c${i}`, i ? `c${i - 1}` : null));
		const aside = reply('aside', `c${DEEPEST}`);
		const tree = replyTree([...chain, aside]);
		const above = pathTo(tree, `c${long - 1}`)!;
		expect(above).toHaveLength(DEEPEST - 1);
		expect(pathTo(tree, 'aside')).toEqual(above);
		expect(allIds(tree)).toEqual([...chain, aside].map((r) => r.id));
		expect(tree[0].under).toBe(long);
	});

	it('shows each reply in a long ring once', () => {
		const long = DEEPEST + 50;
		const ring = Array.from({ length: long }, (_, i) =>
			reply(`r${i}`, `r${(i + long - 1) % long}`)
		);
		expect(allIds(replyTree(ring))).toEqual(ring.map((r) => r.id));
	});
});

describe('pathTo', () => {
	const tree = replyTree([reply('a'), reply('a1', 'a'), reply('a1x', 'a1'), reply('b')]);

	it('gives the replies above one, from the top down', () => {
		expect(pathTo(tree, 'a1x')).toEqual(['a', 'a1']);
		expect(pathTo(tree, 'b')).toEqual([]);
	});

	it('is null for a reply not in the tree', () => {
		expect(pathTo(tree, 'nope')).toBeNull();
	});
});

describe('anchors', () => {
	const id = 'did:plc:abc234/3kabc2def3ghi';
	const tree = replyTree([{ ...reply('x'), id }]);

	it('makes an id with no colons or slashes', () => {
		expect(anchorOf(id)).toBe('reply-did_plc_abc234~3kabc2def3ghi');
	});

	it('finds the reply an anchor in the address stands for', () => {
		expect(idOfAnchor(tree, `#${anchorOf(id)}`)).toBe(id);
		expect(idOfAnchor(tree, encodeURIComponent(anchorOf(id)))).toBe(id);
		expect(idOfAnchor(tree, '#reply-did_plc_other~1')).toBeNull();
		expect(idOfAnchor(tree, '#top')).toBeNull();
		expect(idOfAnchor(tree, '')).toBeNull();
	});
});
