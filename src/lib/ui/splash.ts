/**
 * The splash is the mark, waiting, written into the page itself
 * (src/app.html) for the moment before any of the site's code has arrived.
 * Once there is a page to show, this takes it away. Every page carries
 * src/app.html as it is written, comments and all, so the reasons are here.
 *
 * It is ./Loader.svelte done by CSS alone. The third community stands in two
 * places, so it is two groups that share a turn. ./logo.test.ts keeps the
 * drawing the mark's. It wears the default palette's colours until the site's
 * stylesheet is in. It takes no presses, so that none has to wait for it to go.
 *
 * Under the mark a bar in its three inks fills as the page's files arrive. A
 * page names every file it opens with in its head, and the browser says as it
 * has each one, whether it came from the network or was kept: the script
 * under the splash counts them. It counts files and not bytes, since a page
 * doesn't know how big they are, so the bar slows at the end, where the big
 * ones are. It fills when the last is in, and what is left is starting up.
 *
 * Where the page is being loaded for a new version of the site, words under
 * the bar say so (src/lib/update/NewVersion.svelte leaves a note of it in
 * the tab).
 *
 * The page can be an old one whose files are gone. A phone opening a tab it
 * had put away, or going back, may take the page from the browser's cache
 * without asking the server, and a new version of the site takes the old
 * one's files away. None of the site's code comes then, so what moves an open
 * tab to a new version (src/lib/update) isn't there to do it. So the script
 * listens for anything failing while the splash is up, asks which version is
 * the newest, and loads the page again if this isn't it. It leaves the same
 * note in the tab as src/lib/update does, and keeps to the same ten minutes
 * between tries, so it can't go round and round. Where the page is the newest
 * there is, it was the network, and loading by itself wouldn't mend that.
 *
 * It holds back before it shows, so a page that arrives quickly never flashes
 * it. If the code is slow to come, or never does, the mark would go round for
 * ever: after ten seconds it says so, and offers to load the page again.
 * Without scripts nothing would come to take its place, so it is not shown.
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
