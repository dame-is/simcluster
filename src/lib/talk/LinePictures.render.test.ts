import { describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import type { PictureSource } from '#lib/atproto/pictures.svelte.ts';
import type { LinePicture, Message } from '#lib/data/types.ts';
import type { Viewer } from '#lib/labels/labels.ts';

/**
 * What the chat draws for the pictures that went with a line
 * (./LinePictures.svelte): one print or a pile, and in place of pictures
 * with a content warning, the warning and nothing of them.
 */

const ME = 'did:plc:me';
const ADA = { id: 'did:plc:ada', name: 'Ada' };

const looking = vi.hoisted(() => ({
	viewer: { did: 'did:plc:me', choices: null } as import('#lib/labels/labels.ts').Viewer
}));
vi.mock('#lib/labels/choices.svelte.ts', () => ({ labelChoices: looking }));
vi.mock('#lib/atproto/account.svelte.ts', () => ({
	account: { status: 'in', readingLabelPrefs: 'yes' }
}));

const { default: LinePictures } = await import('./LinePictures.svelte');

const picture = (n: number, alt = ''): LinePicture => ({
	repo: ADA.id,
	blob: `bafkreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz${n}a`,
	mime: 'image/jpeg',
	alt,
	width: 1200,
	height: 800
});
const line = (pictures: LinePicture[], warnings?: string[]): Message => ({
	id: `${ADA.id}/3abc`,
	by: ADA,
	text: '',
	at: 0,
	channel: 'chat',
	pictures,
	...(warnings ? { warnings } : {})
});

/** Nothing is fetched while a page is drawn on a server, so nothing is asked of this. */
const space = { hold: vi.fn(), release: vi.fn() } as unknown as PictureSource;

function drawn(message: Message, viewer: Viewer = { did: ME, choices: null }, compact = false) {
	looking.viewer = viewer;
	return render(LinePictures, { props: { message, space, compact, onopen: () => {} } }).body;
}

const prints = (html: string) => html.match(/class="print[ "]/g)?.length ?? 0;

describe('the pictures with a line of chat', () => {
	it('draws one picture as a print at its own shape, turned a little, as a button', () => {
		const html = drawn(line([picture(2)]));
		expect(html).toContain('<button');
		expect(prints(html)).toBe(1);
		expect(html).toContain('--shape: 1.5');
		expect(html).toMatch(/--tilt: -?0(\.\d+)?deg/);
		expect(html).toContain('--w: 300px');
		expect(html).toContain('A picture with no description. Look at it larger');
	});

	it('draws it smaller in the chat over a room', () => {
		expect(drawn(line([picture(2)]), undefined, true)).toContain('--w: 220px');
	});

	it('leaves saying there is no description to the description, where there is one', () => {
		const html = drawn(line([picture(2, 'a heron on a post')]));
		expect(html).not.toContain('no description');
		expect(html).toContain('Look at it larger');
	});

	it('draws several as a pile, three prints at most, and says how many there are', () => {
		const two = drawn(line([picture(2), picture(3)]));
		expect(prints(two)).toBe(2);
		expect(two).toContain('2 pictures. Look at them larger');
		const four = drawn(line([picture(2), picture(3), picture(4), picture(5)]));
		expect(prints(four)).toBe(3);
		expect(four).toContain('4 pictures. Look at them larger');
	});

	it('covers pictures with a warning, with nothing of them in the page and a button to show them', () => {
		const html = drawn(line([picture(2, 'what it shows'), picture(3)], ['nudity']));
		expect(html).toContain('Nudity');
		expect(html).toContain('Whoever sent these put a content warning on them.');
		expect(html).toContain('Show</button>');
		expect(prints(html)).toBe(0);
		expect(html).not.toContain('what it shows');
		expect(space.hold).not.toHaveBeenCalled();
	});

	it('has no button where the warning can’t be lifted', () => {
		const off = drawn(line([picture(2)], ['porn']), {
			did: ME,
			choices: { adult: false, labels: {} }
		});
		expect(off).not.toContain('<button');
		expect(off).toContain('turned off in your Bluesky settings');
	});

	it('shows them as any others to someone who chose to see such things', () => {
		const html = drawn(line([picture(2)], ['nudity']), {
			did: ME,
			choices: { adult: true, labels: { nudity: 'show' } }
		});
		expect(prints(html)).toBe(1);
		expect(html).not.toContain('Show</button>');
	});

	it('draws nothing for a line with no pictures', () => {
		expect(
			drawn(line([]))
				.replace(/<!--.*?-->/g, '')
				.trim()
		).toBe('');
	});
});
