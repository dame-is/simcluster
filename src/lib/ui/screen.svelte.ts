/**
 * Whether the window is a phone's: the same width the stylesheets turn at
 * (760px), for the few things a stylesheet cannot decide.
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
