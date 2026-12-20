/**
 * The splash is the mark, waiting, written into the page itself
 * (src/app.html) for the moment before any of the site's code has arrived.
 * Once there is a page to show, this takes it away.
 *
 * It holds back before it shows. If it never did, it goes without a trace.
 * If it is on the screen it fades, and the page is there under it.
 */
export function dismissSplash() {
	const splash = document.getElementById('splash');
	if (!splash) return;
	const seen = Number(getComputedStyle(splash).opacity);
	if (!seen || matchMedia('(prefers-reduced-motion: reduce)').matches) {
		splash.remove();
		return;
	}
	const gone = () => splash.remove();
	splash
		.animate([{ opacity: seen }, { opacity: 0 }], {
			duration: 220,
			easing: 'ease-out',
			fill: 'forwards'
		})
		.finished.then(gone, gone);
}
