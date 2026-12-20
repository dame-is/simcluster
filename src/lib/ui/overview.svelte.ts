/**
 * Whether the overview is open: the sheet the site's mark opens, with a box
 * to search in over a list of everywhere there is to go, who is around, who
 * you are here, and how the site looks (src/lib/ui/Overview.svelte).
 *
 * The mark in the middle of the home page opens it, and so does the small
 * one among the site's tools on every other page, and Ctrl+K or ⌘K from
 * anywhere (src/lib/ui/Header.svelte). Its code is loaded the first time it
 * opens.
 */

class Overview {
	/** Whether it has been opened this visit, so its code is loaded. */
	wanted = $state(false);
	open = $state(false);

	show() {
		this.wanted = true;
		this.open = true;
	}

	hide() {
		this.open = false;
	}

	toggle() {
		if (this.open) this.hide();
		else this.show();
	}
}

export const overview = new Overview();
