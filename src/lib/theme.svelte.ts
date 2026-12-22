/**
 * What the site wears: light or dark, and one of a few palettes.
 *
 * Both follow the system until the visitor chooses, and each choice is kept
 * in this browser. Left alone, the shade follows the system's light or dark
 * and the palette is the first one, or the high-contrast one where the
 * system asks for more contrast. src/app.html sets `data-theme` and
 * `data-palette` on <html> before the first paint, so a reload never flashes
 * another look; from then on this module keeps them in step.
 *
 * The palettes' colours are in src/palettes.css, written from
 * scripts/build-palettes.mjs. The list here names them for the picker, in
 * the same order.
 */

export const THEMES = [
	{ id: 'system', name: 'System' },
	{ id: 'light', name: 'Light' },
	{ id: 'dark', name: 'Dark' }
] as const;

export const PALETTES = [
	{
		id: 'riso',
		name: 'Riso',
		about: 'Risograph inks on warm paper: blue, fluorescent pink, mustard'
	},
	{ id: 'triadic', name: 'Triadic', about: 'Three hues, evenly spaced round the wheel' },
	{ id: 'complementary', name: 'Complementary', about: 'Two opposite hues, each in two tones' },
	{ id: 'analogous', name: 'Analogous', about: 'Three warm hues that sit side by side' },
	{ id: 'trans', name: 'Trans pride', about: 'Light blue, pink and white, from the flag' },
	{ id: 'mono', name: 'Monochrome', about: 'One hue in four tones' },
	{ id: 'grayscale', name: 'Grayscale', about: 'No colour at all' },
	{ id: 'contrast', name: 'High contrast', about: 'Black and white, with strong edges' }
] as const;

export type ThemeChoice = (typeof THEMES)[number]['id'];
export type Shade = 'light' | 'dark';
export type PaletteId = (typeof PALETTES)[number]['id'];

const DEFAULT_PALETTE: PaletteId = 'riso';
const CONTRAST_PALETTE: PaletteId = 'contrast';

const THEME_KEY = 'simcluster:theme';
const PALETTE_KEY = 'simcluster:palette';
const isChoice = (v: unknown): v is ThemeChoice => THEMES.some((t) => t.id === v);
const isPalette = (v: unknown): v is PaletteId => PALETTES.some((p) => p.id === v);

const inBrowser = typeof document !== 'undefined';
const dark = inBrowser ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const more = inBrowser ? window.matchMedia('(prefers-contrast: more)') : null;

function kept<T>(key: string, is: (v: unknown) => v is T): T | null {
	try {
		const value = localStorage.getItem(key);
		return is(value) ? value : null;
	} catch {
		return null;
	}
}

function keep(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// The choice just won't be remembered.
	}
}

class Theme {
	/** Light, dark or the system's: what the visitor asked for. */
	choice = $state<ThemeChoice>(inBrowser ? (kept(THEME_KEY, isChoice) ?? 'system') : 'system');
	/** What the system is showing right now. */
	system = $state<Shade>(dark?.matches ? 'dark' : 'light');
	/** What the page is wearing. */
	shade = $derived<Shade>(this.choice === 'system' ? this.system : this.choice);

	/** The palette the visitor picked, or null while they have not. */
	picked = $state<PaletteId | null>(inBrowser ? kept(PALETTE_KEY, isPalette) : null);
	/** Whether the system asks for more contrast. */
	wantsContrast = $state(more?.matches ?? false);
	/** The palette the page is wearing. */
	palette = $derived<PaletteId>(
		this.picked ?? (this.wantsContrast ? CONTRAST_PALETTE : DEFAULT_PALETTE)
	);

	constructor() {
		dark?.addEventListener('change', (event) => {
			this.system = event.matches ? 'dark' : 'light';
			this.wear();
		});
		more?.addEventListener('change', (event) => {
			this.wantsContrast = event.matches;
			this.wear();
		});
		// The site's stylesheet is in by the time anything draws: the bar can take its paper then.
		if (inBrowser && typeof requestAnimationFrame === 'function') requestAnimationFrame(paintBar);
	}

	set(choice: ThemeChoice) {
		this.choice = choice;
		keep(THEME_KEY, choice === 'system' ? null : choice);
		this.wear();
	}

	setPalette(palette: PaletteId) {
		this.picked = palette;
		keep(PALETTE_KEY, palette);
		this.wear();
	}

	/**
	 * Put the look on the page. Where the browser can, the page in its old
	 * colours fades into the page in its new ones (a view transition with
	 * nothing said about it, which is a cross-fade: src/motion.css). Where it
	 * cannot, or less motion is asked for, the colours change in one frame.
	 */
	private wear() {
		const root = document.documentElement;
		const { shade, palette } = this;
		if (root.dataset.theme === shade && root.dataset.palette === palette) return;
		const put = () => {
			// Read now, not when `wear` was called: another choice may have come before the page was ready to change.
			root.dataset.theme = this.shade;
			root.dataset.palette = this.palette;
			paintBar();
		};
		if (
			!('startViewTransition' in document) ||
			document.visibilityState === 'hidden' ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			return put();
		}
		const fade = document.startViewTransition(put);
		// Cut short by another change, say: the colours are on either way.
		fade.ready.catch(() => {});
		fade.finished.catch(() => {});
	}
}

/**
 * The browser's bar, and an installed app's title bar, in the paper the page
 * is wearing. src/app.html starts them on the default palette's, one for
 * light and one for dark; from here both say the same, since the page's
 * shade can differ from the system's.
 */
function paintBar() {
	if (typeof getComputedStyle !== 'function') return;
	const paper = getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim();
	if (!paper) return;
	for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
		meta.content = paper;
	}
}

export const theme = new Theme();
