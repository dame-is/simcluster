import { account } from '#lib/atproto/account.svelte.ts';
import { asksForPrivacy, profiles, wantProfiles } from '#lib/directory/profiles.svelte.ts';
import { loadMembers, type Members } from '#lib/landmarks/directory.ts';
import {
	CINE_FILM,
	CINE_LOG,
	readStatus,
	readViewing,
	shelve,
	type Status,
	type Viewing
} from './films.ts';
import { hostOf, listPage, pool, reposWith } from './read.ts';

/**
 * The shelf of films in the listening room: who in the cluster keeps a diary
 * on Cinebluster, and what is in it. docs/listening.md, "Films", goes through
 * how it is read.
 *
 * It is kept apart from the room's music (listening.svelte.ts), so trouble
 * with one leaves the other alone. It is read once a visit, when the shelf
 * comes near the screen, and what has arrived shows while the rest is read.
 */

export type FilmsReading = 'idle' | 'reading' | 'done' | 'failed';

/** How many hosts are read from at once. */
const LANES = 6;
/** The most pages of 100 read from one account, for each kind of record. */
const MOST_PAGES = 10;

class Films {
	members = $state.raw<Members | null>(null);
	reading = $state<FilmsReading>('idle');
	/** How many people's films could not all be read. */
	missed = $state(0);
	#statuses = $state.raw<ReadonlyMap<string, Status>>(new Map());
	#viewings = $state.raw<ReadonlyMap<string, Viewing>>(new Map());

	/**
	 * Whether someone's films may be shown to whoever is looking. Signed out,
	 * that waits for a profile that doesn't ask otherwise. An account whose
	 * profile is gone (deleted, deactivated or taken down) is shown to nobody.
	 */
	visible = (did: string): boolean => {
		const profile = profiles.get(did);
		if (profile === null) return false;
		return account.status === 'in' || (!!profile && !asksForPrivacy(profile));
	};

	readonly rows = $derived(
		shelve(
			[...this.#statuses.values()].filter((one) => this.visible(one.did)),
			[...this.#viewings.values()].filter((one) => this.visible(one.did))
		)
	);

	readonly people = $derived(
		new Set(this.rows.flatMap((row) => row.watchers.map((one) => one.did))).size
	);

	/** The shelf is near the screen: read it, unless it has been. After a failure this tries again. */
	async open() {
		if (this.reading === 'reading' || this.reading === 'done') return;
		this.reading = 'reading';
		this.missed = 0;
		try {
			const members = await loadMembers();
			this.members = members;
			const kinds = [CINE_FILM, CINE_LOG];
			const lists = await Promise.all(kinds.map((kind) => reposWith(kind)));
			const jobs = lists.flatMap((list, i) =>
				[...list].filter((did) => members.has(did)).map((did) => ({ did, kind: kinds[i] }))
			);
			wantProfiles([...new Set(jobs.map((job) => job.did))]);
			const missed = new Set<string>();
			await pool(jobs, LANES, async ({ did, kind }) => {
				try {
					await this.#read(did, kind);
				} catch {
					missed.add(did);
					this.missed = missed.size;
				}
			});
			this.reading = 'done';
		} catch {
			this.reading = 'failed';
		}
	}

	async #read(did: string, kind: string) {
		const host = await hostOf(did);
		const cursors = new Set<string>();
		let cursor: string | undefined;
		for (let i = 0; i < MOST_PAGES; i++) {
			const page = await listPage(host, did, kind, cursor);
			const now = Date.now();
			if (kind === CINE_FILM)
				this.#statuses = added(
					this.#statuses,
					page.records.map((record) => readStatus(record.uri, did, record.value, now))
				);
			else
				this.#viewings = added(
					this.#viewings,
					page.records.map((record) => readViewing(record.uri, did, record.value, now))
				);
			cursor = page.cursor;
			// A host that gives the same place twice would be read in a circle.
			if (!cursor || cursors.has(cursor)) return;
			cursors.add(cursor);
		}
	}
}

/** The records read so far with a page more, each once by its address. */
function added<T extends { uri: string }>(
	was: ReadonlyMap<string, T>,
	more: readonly (T | null)[]
): ReadonlyMap<string, T> {
	const out = new Map(was);
	for (const one of more) if (one) out.set(one.uri, one);
	return out;
}

export const makeFilms = () => new Films();
export const films = makeFilms();
