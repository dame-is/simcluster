import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countInTitle, pageTitle, titled } from './title.ts';

describe('the count in the tab’s title', () => {
	it('goes before the title, and is left out at nothing', () => {
		expect(titled('Chat · simcluster.net', 3)).toBe('(3) Chat · simcluster.net');
		expect(titled('Chat · simcluster.net', 0)).toBe('Chat · simcluster.net');
		expect(titled('Chat', 100)).toBe('(99+) Chat');
		expect(titled('Chat', NaN)).toBe('Chat');
	});

	describe('kept there', () => {
		/** A document whose title closes up spaces, as a real one's does, and says when it changed. */
		let changed: () => void;
		let title: string;
		const page = {
			head: {},
			get title() {
				return title;
			},
			set title(next: string) {
				title = next.replace(/\s+/g, ' ').trim();
			}
		};

		beforeEach(() => {
			title = 'Home';
			vi.stubGlobal('document', page);
			vi.stubGlobal(
				'MutationObserver',
				class {
					constructor(heard: () => void) {
						changed = heard;
					}
					observe() {}
					disconnect() {
						changed = () => {};
					}
				}
			);
		});
		afterEach(() => vi.unstubAllGlobals());

		it('follows the page, and gives its own title back', () => {
			const stop = countInTitle(2);
			expect(page.title).toBe('(2) Home');
			expect(pageTitle()).toBe('Home');

			page.title = 'Chat';
			expect(pageTitle()).toBe('Chat');
			changed();
			expect(page.title).toBe('(2) Chat');

			stop();
			const last = countInTitle(0);
			expect(page.title).toBe('Chat');
			last();
		});

		it('counts once, however many times it is told', () => {
			page.title = 'A  title  with gaps';
			const stop = countInTitle(1);
			changed();
			changed();
			expect(page.title).toBe('(1) A title with gaps');
			stop();
			const more = countInTitle(4);
			expect(page.title).toBe('(4) A title with gaps');
			more();
		});

		it('leaves alone a title that has a number of its own', () => {
			page.title = '(1) of my favourite posts';
			const stop = countInTitle(3);
			expect(page.title).toBe('(3) (1) of my favourite posts');
			expect(pageTitle()).toBe('(1) of my favourite posts');
			stop();
			countInTitle(0)();
			expect(page.title).toBe('(1) of my favourite posts');
		});
	});
});
