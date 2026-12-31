import { asset } from '$app/paths';
import { SvelteMap } from 'svelte/reactivity';
import { namesUrl, readFile, readItems, readTitles, searchUrl } from './titles.ts';

/**
 * The films' titles for this visit: the list saved with the site
 * (static/films/titles.json), and Wikidata for a film that isn't in it
 * (titles.ts).
 *
 * Only the films a page is about to show are asked for, eight at a time and
 * one lot after another. Wikidata turns away whoever asks too often, so the
 * first request that fails is the last of the visit, and the films left
 * without a title go without.
 */

const AT_ONCE = 8;
const TIMEOUT_MS = 10_000;

class Titles {
	/** A film's title, or null where there is none to be had. One not in it is still being found. */
	#known = new SvelteMap<number, string | null>();
	#queue: number[] = [];
	#asked = new Set<number>();
	#saved: Promise<void> | undefined;
	#busy = false;
	#stopped = false;

	of(film: number): string | null | undefined {
		return this.#known.get(film);
	}

	/** Read the saved list, once a visit. */
	load(): Promise<void> {
		return (this.#saved ??= this.#readSaved());
	}

	async want(films: readonly number[]) {
		const fresh = films.filter((film) => !this.#asked.has(film));
		if (!fresh.length) return;
		for (const film of fresh) this.#asked.add(film);
		await this.load();
		this.#queue.push(...fresh.filter((film) => !this.#known.has(film)));
		await this.#work();
	}

	async #readSaved() {
		try {
			for (const [film, title] of readFile(await getJson(asset('films/titles.json'))))
				this.#known.set(film, title);
		} catch {
			// Without the list every title is asked for.
		}
	}

	async #work() {
		if (this.#busy) return;
		this.#busy = true;
		while (this.#queue.length) {
			const films = this.#queue.splice(0, AT_ONCE);
			let found = new Map<number, string>();
			if (!this.#stopped) {
				try {
					const items = readItems(await getJson(searchUrl(films)));
					if (items.length) found = readTitles(await getJson(namesUrl(items)), films);
				} catch {
					this.#stopped = true;
				}
			}
			for (const film of films) this.#known.set(film, found.get(film) ?? null);
		}
		this.#busy = false;
	}
}

async function getJson(url: string): Promise<unknown> {
	const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!res.ok) throw new Error(String(res.status));
	return res.json();
}

export const makeTitles = () => new Titles();
export const titles = makeTitles();
