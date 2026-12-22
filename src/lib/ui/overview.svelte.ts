/**
 * Whether the overview is open: the sheet with a search box that the site's
 * mark opens, on Home and among the site's tools, and Ctrl+K or ⌘K from
 * anywhere (src/lib/ui/Overview.svelte). Its code is loaded the first time it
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
