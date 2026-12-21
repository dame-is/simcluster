/**
 * The keyboard shortcuts as this browser has them: which are on, the keys
 * for each, whether keys are named beside what they do, and which keys the
 * page that is open keeps for itself (src/lib/keys/actions.ts says what
 * they all are, and KeyHost.svelte listens for them).
 *
 * The choices are kept in this browser and not in the person's account,
 * since which keys come easily depends on the keyboard in front of them,
 * and a phone has none. Other tabs on the same browser follow a change.
 *
 * Hints, the keys named beside what they do, are drawn only where there is
 * a pointer that hovers and a window wider than a phone's: a computer, which
 * is where a keyboard is.
 */

import { untrack } from 'svelte';
import { display } from '#lib/ui/screen.svelte.ts';
import { ACTIONS, actionById, isAction, pageKeysById, type PageKeys } from './actions.ts';
import {
	ariaOf,
	boundOf,
	chordsOf,
	held,
	keyPrefsOf,
	NO_PREFS,
	platformOf,
	textOf,
	withoutShift,
	type Binding,
	type Bound,
	type KeyPrefs
} from './keys.ts';

const KEY = 'simcluster:keys';

function load(): KeyPrefs {
	try {
		const kept = localStorage.getItem(KEY);
		return keyPrefsOf(kept ? JSON.parse(kept) : null, isAction);
	} catch {
		return { ...NO_PREFS, bound: {} };
	}
}

const same = (a: readonly Binding[], b: readonly Binding[]) =>
	a.length === b.length && a.every((binding, i) => binding === b[i]);

class Keys {
	readonly platform = platformOf(typeof navigator === 'undefined' ? undefined : navigator);
	prefs = $state.raw<KeyPrefs>({ ...NO_PREFS, bound: {} });
	/** The pages open now that keep keys for themselves, by the id of their keys in `PAGE_KEYS`. */
	#claims = $state<string[]>([]);
	#fine = $state(false);
	/** While keys are being recorded on the settings page, no shortcut does anything. */
	recording = $state(false);
	/** Whether the list of shortcuts is open over the page, and whether its code has been wanted yet. */
	sheet = $state(false);
	sheetWanted = $state(false);

	constructor() {
		if (typeof window === 'undefined') return;
		this.prefs = load();
		window.addEventListener('storage', (event) => {
			if (event.key === KEY || event.key === null) this.prefs = load();
		});
		const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
		this.#fine = fine.matches;
		fine.addEventListener('change', () => (this.#fine = fine.matches));
	}

	/** Every shortcut and its keys, whether or not shortcuts are on. */
	readonly bound = $derived(boundOf(ACTIONS, this.prefs.bound));

	/** The shortcuts that are on: all of them, those held with ⌘, Ctrl or Alt, or none. */
	readonly live = $derived.by((): Bound[] => {
		const { mode } = this.prefs;
		if (mode === 'off') return [];
		if (mode === 'held') return this.bound.filter((b) => held(chordsOf(b.binding)[0]));
		return this.bound;
	});

	/** The keys kept by the pages that are open now. */
	readonly claimed = $derived(
		[...new Set(this.#claims)].map(pageKeysById).filter((page): page is PageKeys => !!page)
	);

	/** Whether a letter or a sign by itself does anything: the whiteboard asks before taking its own. */
	get letters(): boolean {
		return this.prefs.mode === 'all';
	}

	/** Whether this is a computer, where hints are drawn. */
	get desk(): boolean {
		return this.#fine && !display.phone;
	}

	/** Whether keys are named beside what they do, here and now. */
	get showHints(): boolean {
		return this.desk && this.prefs.hints && this.prefs.mode !== 'off';
	}

	/**
	 * Keep some keys for the page that is open, for as long as it is: the
	 * shortcuts that start with them do nothing there. Returns the way to
	 * give them back, for a component to call as it goes.
	 */
	claim(id: string): () => void {
		// Called from a component's effect, which must not come to depend on the list it changes.
		untrack(() => (this.#claims = [...this.#claims, id]));
		return () =>
			untrack(() => {
				const at = this.#claims.indexOf(id);
				if (at >= 0) this.#claims = this.#claims.filter((_, i) => i !== at);
			});
	}

	/** The page open now that keeps the first key of a binding, if one does. */
	keptBy(binding: Binding): PageKeys | undefined {
		const first = withoutShift(chordsOf(binding)[0]);
		return this.claimed.find((page) => page.claims.includes(first));
	}

	/** The keys a shortcut has, whether or not shortcuts are on. */
	keysOf(id: string): Binding[] {
		return this.bound.filter((b) => b.id === id).map((b) => b.binding);
	}

	/** The first keys that would work for a shortcut on this page now, if any do. */
	liveOf(id: string): Binding | null {
		return this.live.find((b) => b.id === id && !this.keptBy(b.binding))?.binding ?? null;
	}

	/** The keys to name beside a shortcut, where hints are drawn. */
	hintOf(id: string | undefined): Binding | null {
		if (!id || !this.showHints) return null;
		return this.liveOf(id);
	}

	/** A button's title, with its keys after it where hints are drawn: "Post to Bluesky (N)". */
	titleOf(name: string, id: string): string {
		const hint = this.hintOf(id);
		return hint ? `${name} (${textOf(hint, this.platform)})` : name;
	}

	/** What `aria-keyshortcuts` says for a shortcut that is on, where it can say it. */
	ariaFor(id: string): string | undefined {
		const binding = this.liveOf(id);
		return (binding && ariaOf(binding, this.platform)) || undefined;
	}

	/** Whether a shortcut has keys other than the site's own. */
	changed(id: string): boolean {
		return id in this.prefs.bound;
	}

	/* ── Choosing ── */

	set(patch: Partial<Omit<KeyPrefs, 'bound'>>) {
		this.#keep({ ...this.prefs, ...patch });
	}

	/** Give a shortcut these keys. The site's own keys for it are kept as not chosen. */
	bind(id: string, keys: readonly Binding[]) {
		const action = actionById(id);
		if (!action) return;
		const bound = { ...this.prefs.bound };
		if (same(keys, action.keys)) delete bound[id];
		else bound[id] = [...keys];
		this.#keep({ ...this.prefs, bound });
	}

	/** Give a shortcut back the keys the site gives it. */
	reset(id: string) {
		const bound = { ...this.prefs.bound };
		delete bound[id];
		this.#keep({ ...this.prefs, bound });
	}

	/** Every shortcut back as the site has it, on, with hints. */
	resetAll() {
		this.#keep({ ...NO_PREFS, bound: {} });
	}

	#keep(prefs: KeyPrefs) {
		this.prefs = prefs;
		try {
			const plain = prefs.mode === 'all' && prefs.hints && !Object.keys(prefs.bound).length;
			if (plain) localStorage.removeItem(KEY);
			else localStorage.setItem(KEY, JSON.stringify(prefs));
		} catch {
			// It still holds for this visit.
		}
	}

	/* ── The list of shortcuts ── */

	showSheet() {
		this.sheetWanted = true;
		this.sheet = true;
	}

	hideSheet() {
		this.sheet = false;
	}

	toggleSheet() {
		if (this.sheet) this.hideSheet();
		else this.showSheet();
	}
}

export const keys = new Keys();
