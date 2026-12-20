import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOMS, SUBROOMS } from '#lib/rooms.ts';
import { SITE_NAME } from '#lib/site.ts';
import {
	accountCard,
	accountName,
	cardFor,
	cardForImage,
	CARDS,
	HOME_CARD,
	NO_CARD,
	type Card
} from './cards.ts';
import { inks, type Shade } from './inks.ts';
import { standing } from './parts.ts';
import { drawCard, LOOK, lookNamed, renderCard, type Direction } from './render.ts';
import { imagePath, shareTags, withTags } from './tags.ts';
import { world } from './world.ts';

/*
 * Every page has a share card: a picture, a title and a line for wherever a
 * link to it is posted. These keep that true as pages are added, keep the
 * tags pointing at pictures that are really made, and draw every card in
 * every look, which is also what finds a letter the fonts cannot set.
 */

/** Every page the site has, as its address: one for each +page.svelte under src/routes. */
function pages(dir = 'src/routes', path = ''): string[] {
	const found = existsSync(`${dir}/+page.svelte`) ? [path || '/'] : [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) found.push(...pages(`${dir}/${entry.name}`, `${path}/${entry.name}`));
	}
	return found;
}

const DIRECTIONS: Direction[] = ['floor', 'ink', 'tile', 'card'];
const SHADES: Shade[] = ['light', 'dark'];
const { directory, bySlug } = world();

/** The accounts that are hardest to set: the longest handle, one with no handle, and the first. */
const hardest = [
	[...directory.members].sort((a, b) => b.handle.length - a.handle.length)[0],
	directory.members.find((member) => member.slug.startsWith('did:')),
	directory.members[0]
].filter((member) => member !== undefined);

describe('a card for every page', () => {
	const fixed = pages().filter((path) => !path.includes('['));

	it('gives every page that is not about an account a card of its own, or leaves it out on purpose', () => {
		for (const path of fixed) {
			const card = cardFor(path);
			if (NO_CARD.includes(path)) expect(card, path).toBeNull();
			else expect(card?.path, path).toBe(path);
		}
		expect(fixed.length).toBeGreaterThan(NO_CARD.length);
	});

	it('leaves out only pages there are', () => {
		for (const path of NO_CARD) expect(fixed).toContain(path);
	});

	it('has a card for every room and every landmark', () => {
		for (const room of ROOMS) expect(cardFor(room.path)?.name).toBe(room.name);
		for (const sub of SUBROOMS) expect(cardFor(sub.path)?.name).toBe(sub.name);
	});

	it('gives an account the card for its own page', () => {
		for (const member of hardest) {
			const card = cardFor(`/directory/${member.slug}`, bySlug);
			expect(card?.member).toBe(member);
			expect(card?.image).toBe(`directory/${member.slug}`);
		}
	});

	it('gives an address it does not know the card for Home', () => {
		expect(cardFor('/nowhere')).toBe(HOME_CARD);
		expect(cardFor('/directory/nobody.example', bySlug)).toBe(HOME_CARD);
		expect(cardFor('/chat/')).toBe(cardFor('/chat'));
	});

	it('names every picture once, and finds a card by its picture', () => {
		const names = CARDS.map((card) => card.image);
		expect(new Set(names).size).toBe(names.length);
		for (const card of CARDS) expect(cardForImage(card.image)).toBe(card);
	});

	it('says something about every page', () => {
		for (const card of CARDS) {
			expect(card.title, card.path).not.toBe('');
			expect(card.description, card.path).not.toBe('');
			expect(card.alt, card.path).not.toBe('');
		}
	});
});

describe('what a card says', () => {
	it('heads an account’s card with its handle, without the @', () => {
		for (const member of directory.members) {
			expect(accountName(member).startsWith('@'), member.slug).toBe(false);
			expect(accountCard(member).name).toBe(accountName(member));
		}
	});

	it('says who a room is for only where it is for members', () => {
		const open = CARDS.filter((card) => card.open);
		const closed = CARDS.filter((card) => !card.open);
		expect(open).toContain(HOME_CARD);
		expect(closed.length).toBeGreaterThan(0);
		for (const card of open) expect(standing(card, 0, 0, 20, '#000'), card.path).toBe('');
		for (const card of closed) expect(standing(card, 0, 0, 20, '#000'), card.path).not.toBe('');
	});
});

describe('the tags in a page’s head', () => {
	const chat = cardFor('/chat')!;

	it('point at the page and its picture by their whole addresses, where the site’s is known', () => {
		const tags = shareTags(chat, 'https://simcluster.example');
		expect(tags).toContain('<meta property="og:url" content="https://simcluster.example/chat" />');
		expect(tags).toContain(
			'<meta property="og:image" content="https://simcluster.example/og/chat.png" />'
		);
		expect(tags).toContain(`<meta property="og:title" content="Chat · ${SITE_NAME}" />`);
		expect(tags).toContain('<meta property="og:image:width" content="1200" />');
		expect(tags).toContain('<meta property="og:image:height" content="630" />');
		expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />');
	});

	it('start at the site’s root where it is not, and leave the page’s address out', () => {
		const tags = shareTags(chat, '');
		expect(tags).toContain('<meta property="og:image" content="/og/chat.png" />');
		expect(tags).not.toContain('og:url');
	});

	it('point an account’s page at its own picture', () => {
		const member = directory.members[0];
		expect(imagePath(accountCard(member))).toBe(`/og/directory/${member.slug}.png`);
	});

	it('cannot break out of the tag they are in', () => {
		const odd: Card = { ...chat, title: 'A "quoted" <b>title</b> & more' };
		const tags = shareTags(odd, '');
		expect(tags).toContain('content="A &quot;quoted&quot; &lt;b&gt;title&lt;/b&gt; &amp; more"');
	});

	it('go at the end of the head', () => {
		const page = withTags('<html><head><title>x</title></head><body></body></html>', '<meta />');
		expect(page).toMatch(/<title>x<\/title>\s*<meta \/>\s*<\/head>/);
		expect(withTags('{"not":"a page"}', '<meta />')).toBe('{"not":"a page"}');
	});
});

describe('the pictures', () => {
	it('draws every card in every look', () => {
		const accounts = hardest.map(accountCard);
		for (const direction of DIRECTIONS) {
			for (const shade of SHADES) {
				for (const card of [...CARDS, ...accounts]) {
					const svg = drawCard(card, { direction, shade });
					expect(svg, `${card.image} as ${direction}, ${shade}`).toMatch(
						/^<svg[^>]+viewBox="0 0 1200 630"/
					);
					expect(svg).not.toContain('NaN');
					expect(svg).not.toContain('undefined');
				}
			}
		}
	});

	it('wears a look there is, in colours the palette has', () => {
		expect(DIRECTIONS).toContain(LOOK.direction);
		expect(SHADES).toContain(LOOK.shade);
		for (const shade of SHADES) {
			const set = inks(shade);
			for (const card of CARDS) {
				expect(set[card.ink], `${card.ink} in ${shade}`).toMatch(/^#[0-9a-f]{6}$/i);
				expect(set[card.on], `${card.on} in ${shade}`).toMatch(/^#[0-9a-f]{6}$/i);
			}
		}
	});

	it('finds a look by name, and falls back to its own', () => {
		expect(lookNamed('ink')).toEqual({ direction: 'ink', shade: 'light' });
		expect(lookNamed('tile-dark')).toEqual({ direction: 'tile', shade: 'dark' });
		expect(lookNamed('nothing')).toBe(LOOK);
		expect(lookNamed(null)).toBe(LOOK);
	});

	it('makes a PNG 1200 by 630', () => {
		const png = Buffer.from(renderCard(HOME_CARD));
		expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
		expect(png.readUInt32BE(16)).toBe(1200);
		expect(png.readUInt32BE(20)).toBe(630);
	});
});
