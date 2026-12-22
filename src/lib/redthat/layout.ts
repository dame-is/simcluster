/**
 * How the redth.at room lays its posts out, as a floor or as a ledger
 * (./Floor.svelte, ./Ledger.svelte): which tile each post gets on the
 * floor, what the tile says under its title and whether it has room for its
 * author's handle, how deep its tint is, how long the bar of its votes is,
 * who is talking in a post and which answer is quoted beside it. Pure, so it
 * can be tested. The posts and comments are the community's (./community.ts).
 *
 * A tile's size goes by its post's place in the order picked (Hot, New or
 * Top), and its tint by how hot it is beside the others, so under New or Top
 * the floor still shows where the talk is.
 */

import { count } from '#lib/data/text.ts';
import type { Author } from '#lib/data/types.ts';
import { byScore, ordered, type Comment, type Post, type Tally } from './community.ts';

/* ── The two views ── */

export type View = 'floor' | 'ledger';

export const VIEWS: readonly { id: View; name: string; title: string }[] = [
	{ id: 'floor', name: 'Floor', title: 'As a floor: the first posts largest' },
	{ id: 'ledger', name: 'Ledger', title: 'As a ledger: a line to a post, in columns' }
];

const isView = (value: unknown): value is View => VIEWS.some((view) => view.id === value);

/** The view a browser has kept, or the floor when it has kept none it knows. */
export const readView = (raw: string | null): View => (isView(raw) ? raw : 'floor');

/* ── The floor ── */

/** How large a tile's title is set: the first post, the two beside it, the row under those, and the rest. */
export type Tier = 'lead' | 'second' | 'third' | 'rest';

/** A tile's room on the floor, in cells. */
export type Span = { w: number; h: number; tier: Tier };

/** The fewest columns the floor gives the first post a tile with others beside it. */
export const WIDE = 14;

/** What stands beside the floor in a wide window: the card for the picked post, in cells, and the gap before it. */
const BESIDE = { card: 9, gap: 1 } as const;

/** The dashed plot at the end of the floor that posts something, in cells. */
const PLOT = 3;

/** `cols` in three parts that add up to it, the widest first: 18 is 6, 6, 6 and 17 is 6, 6, 5. */
function thirds(cols: number): [number, number, number] {
	const a = Math.ceil(cols / 3);
	const b = Math.ceil((cols - a) / 2);
	return [a, b, cols - a - b];
}

/**
 * How many whole cells the room's sheet is across in a window `width` wide,
 * as src/lib/ui/RoomShell.svelte sets it: as many as fit between the
 * page's edges, up to 28. A guess for before the floor has been measured.
 */
export function sheetCells(width: number, phone: boolean): number {
	const edge = phone ? 16 : 24;
	return Math.max(4, Math.min(28, Math.floor((width - 2 * edge) / 40)));
}

/**
 * How the sheet is shared out: whether the picked post's card stands beside
 * the floor, and how many columns the floor then has. A phone, and a window
 * too narrow for both, give the floor the whole sheet.
 */
export function floorShape(cells: number, phone: boolean): { cols: number; beside: boolean } {
	const cols = cells - BESIDE.card - BESIDE.gap;
	const beside = !phone && cols >= WIDE;
	return { cols: beside ? cols : cells, beside };
}

/**
 * The tile each of `count` posts gets on a floor `cols` cells across, in
 * the order the posts are in, and the plot after them if there is to be one.
 *
 * With room (WIDE columns or more): the first post has a tile six rows
 * tall with the next two stacked beside it; the three after share a row,
 * each a little narrower than the last; and the rest go three to a row. The
 * last row gives the plot its three cells where it has three posts, and
 * otherwise leaves the paper bare past them.
 *
 * Narrower, as on a phone: the first two posts each have the floor's
 * width, and the rest go two to a row. One left over has a row to itself.
 */
export function floorPlan(
	count: number,
	cols: number,
	plot = false
): { tiles: Span[]; plot: Span | null } {
	const c = Math.max(4, Math.floor(cols));
	const n = Math.max(0, Math.floor(count));
	const tiles: Span[] = [];
	const land: Span | null = plot ? { w: Math.min(PLOT, c), h: 3, tier: 'rest' } : null;

	if (c < WIDE) {
		const left = Math.ceil(c / 2);
		for (let i = 0; i < n; i++) {
			if (i === 0) tiles.push({ w: c, h: 4, tier: 'lead' });
			else if (i === 1) tiles.push({ w: c, h: 3, tier: 'second' });
			else if (i === n - 1 && (n - 2) % 2 === 1) tiles.push({ w: c, h: 3, tier: 'rest' });
			else tiles.push({ w: (i - 2) % 2 === 0 ? left : c - left, h: 4, tier: 'rest' });
		}
		return { tiles, plot: land };
	}

	const lead = Math.round((c * 10) / 18);
	const fourth = Math.ceil(c / 3) + 1;
	const fifth = Math.ceil((c - fourth) / 2);
	const row = [fourth, fifth, c - fourth - fifth];
	const rest = n - 6;
	const lastRow = rest > 0 ? Math.floor((rest - 1) / 3) : -1;
	const inLast = rest > 0 ? rest - lastRow * 3 : 0;

	for (let i = 0; i < n; i++) {
		if (i === 0) tiles.push({ w: lead, h: 6, tier: 'lead' });
		else if (i < 3) tiles.push({ w: c - lead, h: 3, tier: 'second' });
		else if (i < 6) tiles.push({ w: row[i - 3], h: 4, tier: 'third' });
		else {
			const at = i - 6;
			const last = Math.floor(at / 3) === lastRow;
			const widths = last && inLast === 3 && land ? thirds(c - land.w) : thirds(c);
			tiles.push({ w: last && inLast < 3 ? widths[0] : widths[at % 3], h: 3, tier: 'rest' });
		}
	}
	return { tiles, plot: land };
}

/**
 * The most people talking in a post whose discs follow its count of
 * comments. A tile shows as many of them as its line has room for
 * (./Floor.svelte), and a count of any past these.
 */
export const TALKERS = 4;

/** How a tile is signed along its foot: with its author's disc and handle, the disc alone, or not at all. */
export type Signed = 'handle' | 'disc' | 'none';

/**
 * How a tile `w` cells across is signed along its foot, where the way in or
 * the arrows are too. With room it has its author's disc and their handle,
 * and with less the disc alone. A tile with the arrows on it (`votes`) has
 * less room than one with only its way in, and on the narrowest, which the
 * smallest phones have, the arrows take the whole foot and nobody signs it.
 */
export function signedWith(w: number, votes: boolean): Signed {
	if (votes) return w >= 6 ? 'handle' : w >= 4 ? 'disc' : 'none';
	return w >= 5 ? 'handle' : 'disc';
}

/**
 * Whether a tile's line under its title says how many comments its post has:
 * every tile but a narrow one with no arrows, which has room for the points
 * alone. The discs of whoever is talking follow the count, so a tile whose
 * line leaves it out shows none.
 */
export const saysComments = (w: number, votes: boolean, veiled = false): boolean =>
	veiled || votes || w >= 5;

/**
 * What a tile `w` cells across says under its title: its post's points, and
 * with room its pictures and its comments, the comments last so the discs of
 * whoever is talking stand next to them. A tile with the arrows on it
 * (`votes`) has the score between them, so the line leaves the points out,
 * and has the pictures a little sooner. A stub (`veiled`) has no votes to
 * count and no pictures to show, and says the comments.
 */
export function tileSays(
	post: Pick<Post, 'tally' | 'comments' | 'embed'>,
	w: number,
	votes: boolean,
	veiled = false
): string {
	const comments = count(post.comments, 'comment');
	if (veiled) return comments;
	const shots = post.embed?.kind === 'images' ? post.embed.images.length : 0;
	const pictures = shots ? [count(shots, 'picture')] : [];
	if (votes) return [...(w > 5 ? pictures : []), comments].join(' · ');
	const points = count(post.tally.score, 'point');
	if (!saysComments(w, votes)) return points;
	return [points, ...(w > 7 ? pictures : []), comments].join(' · ');
}

/* ── How hot ── */

/**
 * How deep a post's tint is, by its place among the hottest, as a multiple
 * of the tint a palette gives a room's tile on Home (`--tile-mix`). The
 * rest have the palest. Going by the palette's own tint keeps what is
 * written on a tile readable in every palette: the high-contrast one has a
 * paler tile, and so paler posts.
 */
const TINTS = [1.7, 1.4, 1.2, 1.05, 0.9, 0.8, 0.7, 0.6];
const PALEST = 0.45;

/** How many of the hottest posts have a tint deep enough that the small words on them are set in the darkest ink. */
export const DEEP = 3;

/** Each post's place among `posts` by how hot it is at `now`, the hottest 0, by the post's id. */
export function heatOf(posts: readonly Post[], now: number): Map<string, number> {
	return new Map(ordered(posts, 'hot', now).map((post, at) => [post.id, at]));
}

export const tintOf = (place: number | undefined): number =>
	place === undefined ? PALEST : (TINTS[place] ?? PALEST);

/* ── Votes, as a bar ── */

/**
 * A post's votes as two lengths of one bar, in percent of the bar's track:
 * the ups, then the downs. The post with the most votes in the list
 * (`most`) fills the track, and the others are as long as their share of
 * that. A post with no votes has no bar.
 */
export function splitBar(
	tally: Pick<Tally, 'up' | 'down'>,
	most: number
): { up: number; down: number } {
	if (!(most > 0)) return { up: 0, down: 0 };
	const share = (n: number) => Math.round((Math.max(0, Math.min(n, most)) / most) * 1000) / 10;
	return { up: share(tally.up), down: share(tally.down) };
}

export const mostVotes = (posts: readonly Post[]): number =>
	posts.reduce((most, post) => Math.max(most, post.tally.up + post.tally.down), 0);

/* ── Who is talking ── */

/**
 * Whoever has commented on a post, each once, whoever spoke last first.
 * Nobody hidden from the viewer is among them: their comments are stubs
 * (src/lib/blocks), and a stub doesn't say whose it is.
 */
export function talkersOf(comments: readonly Comment[] | undefined): Author[] {
	const seen = new Set<string>();
	const out: Author[] = [];
	for (const comment of [...(comments ?? [])].sort((a, b) => b.at - a.at)) {
		if (comment.veil || !comment.by.id || seen.has(comment.by.id)) continue;
		seen.add(comment.by.id);
		out.push(comment.by);
	}
	return out;
}

/**
 * The comment to quote beside a post: the best-liked one that has words,
 * and among equals the oldest, as comments are ordered under a post. Null
 * when nobody has said anything the viewer can read.
 */
export function bestAnswer(comments: readonly Comment[] | undefined): Comment | null {
	const said = (comments ?? []).filter((comment) => !comment.veil && comment.text.trim());
	return said.length ? [...said].sort(byScore)[0] : null;
}
