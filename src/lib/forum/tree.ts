/**
 * Replies as a tree: each reply under the one it answers, oldest first at
 * every level, as a conversation is read. The forum's replies to a thread,
 * the replies under an icebreaker answer and the comments on a post in the
 * redth.at room (src/lib/redthat/) are all laid out this way.
 *
 * Anyone in the rooms can write any record, so the tree does not trust what
 * a reply says it answers. A reply whose parent is gone (deleted, or taken
 * down by the group) keeps its place under a stand-in for it, so the
 * replies to one gone reply stay together. Replies that answer each other
 * in a ring, which only a forged record can do, are cut at the oldest of
 * them, which goes to the top. A chain of replies goes DEEPEST levels down
 * and no further: what comes after is listed under the last of them.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Reply } from '#lib/data/types.ts';

/**
 * What can be put in a tree at all: something with an id that answers
 * another by its id, or answers the top (null). A redth.at comment is one.
 */
export type Twig = { id: string; parent: string | null };

/** What the forum's tree needs of a reply: a forum reply and a reply to an answer both have it. */
export type Branch = Pick<Reply, 'id' | 'parent' | 'body' | 'by' | 'at' | 'veil'>;

export type TreeNode<T extends Twig = Branch> = {
	/** The reply's id, or the id a gone reply had. */
	id: string;
	/** The reply, or null for one that is no longer there and has replies under it. */
	reply: T | null;
	children: TreeNode<T>[];
	/** How many replies are under it, at every depth, not counting stand-ins. */
	under: number;
};

/**
 * How many levels the tree has at most. Each is drawn inside the last, and a
 * page stops setting replies in long before this.
 */
export const DEEPEST = 50;

/**
 * The replies of one thread, or under one answer, as a tree. `replies`
 * should be oldest first, as the rooms give them.
 */
export function replyTree<T extends Twig = Branch>(replies: readonly T[]): TreeNode<T>[] {
	/** Where each reply comes in the order they were given. */
	const order = new Map(replies.map((r, i) => [r.id, i] as const));
	const kids = new Map<string, T[]>();
	/** What sits at the top, in order: replies to the thread, and stand-ins, where their first reply came. */
	const top: { id: string; reply: T | null }[] = [];
	const placed = new Set<string>();

	for (const reply of replies) {
		const parent = reply.parent;
		if (parent === null || parent === reply.id) {
			top.push({ id: reply.id, reply });
			continue;
		}
		const list = kids.get(parent);
		if (list) list.push(reply);
		else kids.set(parent, [reply]);
		if (!order.has(parent) && !placed.has(parent)) {
			placed.add(parent);
			top.push({ id: parent, reply: null });
		}
	}

	const seen = new Set<string>();
	const build = (id: string, reply: T | null, level = 1): TreeNode<T> => {
		seen.add(id);
		const children: TreeNode<T>[] = [];
		const last = level === DEEPEST - 1;
		const below = [...(kids.get(id) ?? [])];
		for (const child of below) {
			// The parent's own parent can be among its children only in a ring: it is placed already.
			if (child.parent === child.id || seen.has(child.id)) continue;
			if (last) {
				// The replies to this one are listed beside it, since there is no level left for them.
				seen.add(child.id);
				children.push({ id: child.id, reply: child, children: [], under: 0 });
				for (const next of kids.get(child.id) ?? []) below.push(next);
			} else {
				children.push(build(child.id, child, level + 1));
			}
		}
		if (last) children.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
		const under = children.reduce((n, c) => n + (c.reply ? 1 : 0) + c.under, 0);
		return { id, reply, children, under };
	};

	const roots = top.map(({ id, reply }) => build(id, reply));
	// What is left answers in a ring: the oldest goes to the top, and the rest follow under it.
	for (const reply of replies) {
		if (!seen.has(reply.id)) roots.push(build(reply.id, reply));
	}
	return roots;
}

/** The ids from the top of the tree down to the node with `id`, not counting it; null when it is not there. */
export function pathTo<T extends Twig>(nodes: readonly TreeNode<T>[], id: string): string[] | null {
	for (const node of nodes) {
		if (node.id === id) return [];
		const below = pathTo(node.children, id);
		if (below) return [node.id, ...below];
	}
	return null;
}

export function allIds<T extends Twig>(nodes: readonly TreeNode<T>[]): string[] {
	return nodes.flatMap((node) => [node.id, ...allIds(node.children)]);
}

/**
 * The id of a reply's element on the page, for a link straight to it
 * (`#reply-…`). A reply's id (`did:plc:…/rkey`) has characters that are
 * awkward in an address, so they are swapped for ones that are not.
 */
export const anchorOf = (id: string) => `reply-${id.replaceAll(':', '_').replaceAll('/', '~')}`;

/** The id of the node whose anchor is `hash` (with or without its `#`), if it is in the tree. */
export function idOfAnchor<T extends Twig>(
	nodes: readonly TreeNode<T>[],
	hash: string
): string | null {
	let name = hash.startsWith('#') ? hash.slice(1) : hash;
	try {
		name = decodeURIComponent(name);
	} catch {
		// Not percent-encoded, then.
	}
	if (!name.startsWith('reply-')) return null;
	return allIds(nodes).find((id) => anchorOf(id) === name) ?? null;
}
