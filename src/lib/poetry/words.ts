/**
 * Post Poetry's word tiles: posts cut into bare lowercase words and mixed
 * with a few staple words and word endings, so that sentences can be built.
 * Ported from Anisota's Word Magnets (src/utils/wordMagnets.js in
 * atpota-to/anisota), so a kit here has the make-up of a kit there:
 *
 * - Links, @handles and #hashtags are dropped whole. Contractions fold
 *   (don't becomes dont); only runs of letters are kept, two to fourteen
 *   letters long.
 * - A kit from many posts leads with the words the posts use more than
 *   once, and leaves out the staples, which it adds back itself. Staples
 *   and endings are held to about a fifth of the kit.
 * - No word is on more than two tiles.
 *
 * What is new here is the day's kit: every word the day's post uses (to two
 * of each), with staples the post does not use. It is shuffled by the day
 * and the post, so everyone is dealt the same tiles in the same heap.
 *
 * Pure, and free of the browser, so the schedule script can count words
 * with it (scripts/gather-daily-posts.ts).
 */

/** Staple words every kit leads with when it has staples. */
export const CORE_GLUE = ['the', 'a', 'and', 'of', 'to', 'is', 'it', 'in'] as const;

/** Staples a kit takes some of, after the core ones. */
const ESSENTIAL_GLUE = [
	'the',
	'a',
	'and',
	'but',
	'or',
	'of',
	'to',
	'in',
	'on',
	'with',
	'for',
	'i',
	'you',
	'we',
	'it',
	'my',
	'your',
	'this',
	'that',
	'is',
	'are',
	'was',
	'be',
	'do',
	'have',
	'will',
	'not',
	'no',
	'like',
	'when',
	'here',
	'now'
];

/** A wider pool, so each kit's staples vary. */
const EXTRA_GLUE = [
	'an',
	'if',
	'so',
	'as',
	'at',
	'by',
	'from',
	'into',
	'over',
	'under',
	'after',
	'they',
	'he',
	'she',
	'me',
	'us',
	'them',
	'our',
	'these',
	'those',
	'there',
	'were',
	'am',
	'did',
	'has',
	'had',
	'would',
	'could',
	'should',
	'then',
	'how',
	'why',
	'who',
	'all',
	'some',
	'more',
	'most',
	'want',
	'feel',
	'see',
	'go',
	'come',
	'make',
	'time',
	'day',
	'night',
	'light',
	'dark'
];

const ALL_GLUE = new Set([...ESSENTIAL_GLUE, ...EXTRA_GLUE]);

/** Word endings, put on tiles of their own. */
export const FRAGMENTS = ['s', 'ed', 'ing', 'ly', 'er', 'est'] as const;

/** At most this share of a kit is staples and endings. */
const FILLER_RATIO = 0.2;

/** A kit with staples has at least this many tiles: when posts give little, staples make it up. */
const MIN_KIT_WORDS = 24;

/** Tiles a word can be on. */
const MOST_OF_A_WORD = 2;

/** What survives cutting up but is no word. */
const STOP_WORDS = new Set(['http', 'https', 'www', 'com', 'org', 'net', 'rt', 'via', 'amp']);

/** Common endings of domains, so a link without its https ("youtu.be") goes whole. */
const URL_TLDS = new Set([
	'com',
	'org',
	'net',
	'io',
	'be',
	'co',
	'gg',
	'tv',
	'me',
	'app',
	'dev',
	'xyz',
	'info',
	'ly',
	'gov',
	'edu',
	'uk',
	'us',
	'ca',
	'de',
	'fr',
	'jp',
	'to',
	'gl',
	'gd',
	'in',
	'ai',
	'so',
	'sh',
	'fm',
	'cc',
	'biz',
	'site',
	'link',
	'page',
	'social',
	'art',
	'news',
	'blog',
	'live',
	'tech',
	'online',
	'store'
]);

/**
 * A post's text as bare candidate words, in the order it has them. It goes
 * token by token, so whole links, handles and hashtags are dropped before
 * the rest is brought down to letters.
 */
export function tokenize(text: string): string[] {
	const out: string[] = [];
	for (const token of text.split(/\s+/)) {
		if (!token) continue;
		const low = token.toLowerCase();
		if (low[0] === '#' || low[0] === '@') continue;
		if (low.includes('://') || low.includes('/')) continue;
		if (low.startsWith('www.')) continue;
		const tlds = low.match(/\.([a-z]{2,})/g);
		if (tlds?.some((t) => URL_TLDS.has(t.slice(1)))) continue;
		const cleaned = low
			.replace(/['’`]/g, '')
			.replace(/[^a-z]+/g, ' ')
			.trim();
		if (cleaned) out.push(...cleaned.split(/\s+/));
	}
	return out;
}

/** Whether a word can go on a tile: two to fourteen letters, a word, and not one letter over and over. */
export function isUsableWord(word: string): boolean {
	if (word.length < 2 || word.length > 14) return false;
	if (STOP_WORDS.has(word)) return false;
	return !/^(.)\1+$/.test(word);
}

/** The words of a post that can go on tiles, in order. */
export const usableWords = (text: string) => tokenize(text).filter(isUsableWord);

/** How many of a post's words can go on tiles: what the day's post is held to. */
export const countWords = (text: string) => usableWords(text).length;

/* ── Chance ── */

/** A number from 0 up to 1. */
export type Rand = () => number;

/** A string as a 32-bit number, the same everywhere (FNV-1a). */
export function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

/** Numbers that come out the same for the same seed (mulberry32). */
export function seeded(seed: string | number): Rand {
	let a = typeof seed === 'number' ? seed >>> 0 : hash(seed);
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A shuffled copy (Fisher–Yates). */
export function shuffle<T>(list: readonly T[], rand: Rand = Math.random): T[] {
	const out = list.slice();
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/* ── Kits ── */

/** A post to cut up: its text, and where it is. */
export type SourcePost = { uri: string; text: string };

/**
 * A tile in a kit. `id` stays with it wherever it goes, so the heap keeps
 * its places as tiles are taken out. `sources` is the post it came from, or
 * none for a staple the posts do not have.
 */
export type KitTile = { id: string; word: string; fragment: boolean; sources: string[] };

const isFragment = (word: string) => (FRAGMENTS as readonly string[]).includes(word);

/** Words with any after the second of each left out. */
function capDuplicates(words: readonly string[]): string[] {
	const seen = new Map<string, number>();
	return words.filter((word) => {
		const n = seen.get(word) ?? 0;
		seen.set(word, n + 1);
		return n < MOST_OF_A_WORD;
	});
}

/** Staples and endings for a kit of `content` words from posts, leaving out words it has. */
function filler(content: readonly string[], rand: Rand): { glue: string[]; endings: string[] } {
	let budget = Math.round(content.length * (FILLER_RATIO / (1 - FILLER_RATIO)));
	if (content.length + budget < MIN_KIT_WORDS) budget = MIN_KIT_WORDS - content.length;
	const endings = FRAGMENTS.slice(0, Math.min(FRAGMENTS.length, Math.round(budget * 0.35)));
	const has = new Set(content);
	const extras = shuffle(
		[...ESSENTIAL_GLUE.filter((w) => !(CORE_GLUE as readonly string[]).includes(w)), ...EXTRA_GLUE],
		rand
	);
	const glue = [...new Set([...CORE_GLUE, ...extras])]
		.filter((w) => !has.has(w))
		.slice(0, Math.max(0, budget - endings.length));
	return { glue, endings };
}

/** Tiles for words, each with the posts it can be said to come from. */
function tiles(
	words: readonly string[],
	sourcesOf: Map<string, string[]>,
	rand: Rand,
	prefix: string
): KitTile[] {
	return words.map((word, i) => {
		const from = sourcesOf.get(word) ?? [];
		return {
			id: `${prefix}${i}-${word}`,
			word,
			fragment: isFragment(word),
			sources: from.length ? [from[Math.floor(rand() * from.length)]] : []
		};
	});
}

/**
 * A kit from many posts, as Anisota builds one: up to `target` of their
 * words, those they use more than once first, with staples and endings.
 */
export function kitFromPosts(
	posts: readonly SourcePost[],
	{ target = 40, rand = Math.random }: { target?: number; rand?: Rand } = {}
): KitTile[] {
	const counts = new Map<string, number>();
	const sourcesOf = new Map<string, string[]>();
	for (const post of posts) {
		for (const word of usableWords(post.text)) {
			counts.set(word, (counts.get(word) ?? 0) + 1);
			const from = sourcesOf.get(word) ?? [];
			if (!from.includes(post.uri)) from.push(post.uri);
			sourcesOf.set(word, from);
		}
	}
	const candidates = [...counts.keys()].filter((w) => !ALL_GLUE.has(w));
	const content = [
		...shuffle(
			candidates.filter((w) => counts.get(w)! > 1),
			rand
		),
		...shuffle(
			candidates.filter((w) => counts.get(w) === 1),
			rand
		)
	].slice(0, target);
	const { glue, endings } = filler(content, rand);
	const words = capDuplicates(shuffle([...content, ...glue, ...endings], rand));
	return tiles(words, sourcesOf, rand, 'k');
}

/**
 * The day's kit: every word the post uses, up to two of each, so the whole
 * post can be made again or made into something else, with staples it does
 * not use and endings. The same for everyone who is dealt it: shuffled by
 * the day and the post.
 */
export function kitFromDay(post: SourcePost, day: string): KitTile[] {
	const rand = seeded(`${day} ${post.uri}`);
	const content = capDuplicates(usableWords(post.text));
	const sourcesOf = new Map<string, string[]>(content.map((word) => [word, [post.uri]]));
	const { glue, endings } = filler(content, rand);
	return tiles(shuffle([...content, ...glue, ...endings], rand), sourcesOf, rand, 'd');
}
