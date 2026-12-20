/**
 * Whether the window is a phone's: narrow enough that the site's tools are
 * a dock along the bottom and what they open are sheets over the page. The
 * same width the stylesheets turn at (760px), for the few things a
 * stylesheet cannot decide: whether what is picked on Home is described in a
 * card beside it or a sheet over the foot of the screen, and what a page
 * says where it has less room.
 */

const PHONE = '(max-width: 760px)';

class Display {
	phone = $state(false);

	constructor() {
		if (typeof window === 'undefined') return;
		const query = window.matchMedia(PHONE);
		this.phone = query.matches;
		query.addEventListener('change', () => (this.phone = query.matches));
	}
}

export const display = new Display();
