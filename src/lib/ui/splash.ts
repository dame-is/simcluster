/**
 * The splash is the mark, waiting, written into the page itself
 * (src/app.html) for the moment before any of the site's code has arrived.
 * Once there is a page to show, this takes it away.
 *
 * It is ./Loader.svelte done without that code: the same drawing, with each
 * community going out along its own way and home again in its turn, by CSS
 * alone. The third community stands in two places, so it is two groups that
 * share a turn. ./logo.test.ts keeps the drawing the mark's. It wears the
 * palette once the site's stylesheet is in, and the colours written in
 * src/app.html, the default palette's, until then. Nothing under it can be
 * pressed yet, and no press should have to wait for it to go, so it takes
 * none itself.
 *
 * It holds back before it shows, so a page that arrives quickly never
 * flashes it. If it never did show, it goes without a trace. If it is on
 * the screen it fades, and the page is there under it. If the code is slow
 * to come, or never does, the mark would go round for ever: after ten
 * seconds it says so, and offers to load the page again. Without scripts
 * nothing would come to take its place, so there it is not shown.
 *
 * Every page carries src/app.html as it is written, comments and all, so
 * the reasons are here and it only points to them.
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
