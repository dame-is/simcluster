/**
 * What the members were called and looked like the last time this browser
 * saw them. It stands in until each has been read again (./names.svelte.ts,
 * ./faces.svelte.ts), so someone coming back reads names from the start, and
 * not DIDs cut short that turn into handles and then into names.
 *
 * It is kept with the rest of what this browser keeps of the group
 * (./saved.ts), for the member signed in, and goes when they sign out. It
 * goes from here as well when the group says they are no longer a member
 * (./group.svelte.ts opens this for nobody then): what is held here would
 * otherwise be kept again with the next thing learned, after the rest had
 * been cleared, and nothing more is kept until they are a member again.
 */

import type { Face } from './faces.ts';
import { readThing, writeThing } from './saved.ts';

const KEPT_AS = 'people';
/** How long what is learned is gathered before it is kept. */
const KEEP_MS = 3_000;

type Kept = { v: 1; handles: [string, string][]; faces: [string, Face][] };

class Known {
	#for: string | null = null;
	#handles = $state.raw<ReadonlyMap<string, string>>(new Map());
	#faces = $state.raw<ReadonlyMap<string, Face>>(new Map());
	/** Learned this visit and not kept yet, over what was kept before. */
	#newHandles: ReadonlyMap<string, string> | null = null;
	#newFaces = new Map<string, Face | null>();
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		// The tab may not be looked at again before it goes.
		if (typeof document === 'undefined') return;
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') this.#keepNow();
		});
	}

	/**
	 * Bring back what was kept for whoever is signed in; for nobody, let go of
	 * it, and keep nothing that is learned until there is somebody again.
	 */
	async open(did: string | null) {
		if (did === this.#for) return;
		this.#for = did;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#newHandles = null;
		this.#newFaces.clear();
		this.#handles = new Map();
		this.#faces = new Map();
		if (!did) return;
		const kept = (await readThing(did, KEPT_AS)) as Kept | null;
		if (this.#for !== did || kept?.v !== 1) return;
		try {
			this.#handles = new Map(kept.handles);
			this.#faces = new Map(kept.faces);
		} catch (e) {
			console.warn('Names: kept copy', e);
		}
	}

	/** Whether there are handles from before to go by. */
	get any(): boolean {
		return this.#handles.size > 0;
	}

	handle(did: string): string | undefined {
		return this.#handles.get(did);
	}

	face(did: string): Face | undefined {
		return this.#faces.get(did);
	}

	learnHandles(members: readonly { did: string; handle?: string }[]) {
		this.#newHandles = new Map(members.flatMap((m) => (m.handle ? [[m.did, m.handle]] : [])));
		this.#keepSoon();
	}

	/** Someone's face has been read; null when they have none to show. */
	learnFace(did: string, face: Face | null) {
		this.#newFaces.set(did, face);
		this.#keepSoon();
	}

	#keepSoon() {
		if (this.#for) this.#timer ??= setTimeout(() => this.#keepNow(), KEEP_MS);
	}

	/** Keep what has been learned now, if anything has. */
	#keepNow() {
		if (this.#timer === undefined) return;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		if (!this.#for) return;
		const handles = this.#newHandles ?? this.#handles;
		const faces = new Map<string, Face | null>([...this.#faces, ...this.#newFaces]);
		void writeThing(this.#for, KEPT_AS, {
			v: 1,
			handles: [...handles],
			// Only of people still in the group, once it is known who that is.
			faces: [...faces].filter(
				(one): one is [string, Face] => !!one[1] && (!this.#newHandles || handles.has(one[0]))
			)
		} satisfies Kept);
	}
}

export const known = new Known();
