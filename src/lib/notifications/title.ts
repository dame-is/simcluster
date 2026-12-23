/**
 * The bell's count in the browser's tab, before the page's own title:
 * "(3) Chat · simcluster.net". Each page sets its title as it always did,
 * and the layout (src/routes/+layout.svelte) keeps the count in front of
 * whatever that is. Whoever wants the page's own title asks pageTitle()
 * rather than the document.
 */

/** A page's title with the count before it, or as it is when nothing is new. */
export function titled(title: string, count: number): string {
	if (!(count > 0)) return title;
	return `(${count > 99 ? '99+' : Math.floor(count)}) ${title}`;
}

/** The page's own title, and what the document's was when the count was last put in it. */
let own = '';
let shown: string | null = null;

/** What the page called itself, without the count. */
export const pageTitle = (): string => (document.title === shown ? own : document.title);

/** Keep a count in the tab's title, whatever page comes. Returns what stops it. */
export function countInTitle(count: number): () => void {
	const put = () => {
		const title = pageTitle();
		if (document.title === shown && document.title === titled(own, count)) return;
		own = title;
		document.title = titled(own, count);
		// As the document has it, which closes up spaces: compared with what was set, it could
		// look like a title of the page's own, and be given a count again.
		shown = document.title;
	};
	put();
	const watch = new MutationObserver(put);
	watch.observe(document.head, { childList: true, subtree: true, characterData: true });
	return () => watch.disconnect();
}
