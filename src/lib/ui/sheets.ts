/**
 * Moves a page's stylesheets from its head to just under the splash, as the
 * site is built (src/hooks.server.ts).
 *
 * A browser draws nothing at all until the stylesheets in a page's head are
 * in, and there are some forty of them, so the splash, which carries its own
 * styles so that it can be the first thing there, came up only once most of
 * the wait was over. A stylesheet further down holds back only what comes
 * after it. What comes after these is the script that starts the site, which
 * waits for them as it did before, so nothing is ever drawn without them.
 *
 * In the head each is asked for ahead of time instead, so they arrive as soon
 * as they did, and the script under the splash finds them there to count.
 */

/** Where they go, in src/app.html. */
export const HERE = '<!-- stylesheets: src/lib/ui/sheets.ts -->';

const SHEET = /[ \t]*<link\s[^>]*rel="stylesheet"[^>]*>\n?/g;

export function sheetsUnderSplash(html: string): string {
	const head = html.indexOf('</head>');
	const here = html.indexOf(HERE);
	if (head < 0 || here < head) return html;
	const sheets: string[] = [];
	const top = html.slice(0, head).replace(SHEET, (sheet) => {
		sheets.push(sheet.trim());
		return sheet.replace('rel="stylesheet"', 'rel="preload" as="style"');
	});
	return top + html.slice(head).replace(HERE, () => sheets.join('\n\t\t'));
}
