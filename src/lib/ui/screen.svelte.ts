/**
 * Whether the window is a phone's: narrow enough that the site's bar is a
 * dock along the bottom and panels are sheets over the page. The same
 * width the stylesheets turn at (760px), for the few things a stylesheet
 * cannot decide: how much of the floor a sheet covers, and whether a panel
 * holds the sign-in box or a button that opens it.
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
