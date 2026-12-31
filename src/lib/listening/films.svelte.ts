import { account } from '#lib/atproto/account.svelte.ts';
import { asksForPrivacy, profiles, unread, wantProfiles } from '#lib/directory/profiles.svelte.ts';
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
import { everyPage, pool, reposWith } from './read.ts';

/**
 * The shelf of films in the listening room: who in the cluster keeps a diary
 * on Cinebluster, and what is in it. docs/listening.md, "Films", goes through
 * how it is read.
 *
 * It is kept apart from the room's music (listening.svelte.ts), so trouble
 * with the films leaves the music alone. It is read once a visit, when the
 * shelf comes near the screen, and each person's films show once they are in.
 */

export type FilmsReading = 'idle' | 'reading' | 'done' | 'failed';

/** How many hosts are read from at once. */
const LANES = 6;
/** How long the titles wait for the last of the diaries. */
const PATIENCE_MS = 8_000;

class Films {
	members = $state.raw<Members | null>(null);
	reading = $state<FilmsReading>('idle');
	/** The rows have settled, or have been waited for long enough, and their titles can be looked up. */
	settled = $state(false);
	/** Whose diaries there are to read. */
	#diarists = $state.raw<readonly string[]>([]);
	/** The lists read to their end, by kind and account. Trying again leaves these alone. */
	#whole = new Set<string>();
	/** Whose could not be read to the end. */
	#missed = $state.raw<ReadonlySet<string>>(new Set());
	/** Whose records of how they stand with a film are not all in. */
	#unsure = $state.raw<ReadonlySet<string>>(new Set());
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
			[...this.#viewings.values()].filter((one) => this.visible(one.did)),
			this.#unsure
		)
	);

	readonly people = $derived(
		new Set(this.rows.flatMap((row) => row.watchers.map((one) => one.did))).size
	);

	/** Something is still to come: a diary, or word of whether someone may be shown. */
	readonly waiting = $derived(
		this.reading === 'idle' ||
			this.reading === 'reading' ||
			(this.reading === 'done' && account.status !== 'in' && this.#diarists.some(unread))
	);

	/**
	 * Some of it couldn't be read: all of it, a diary, or, signed out, whether
	 * someone may be shown. The diary of an account that is gone is no loss,
	 * since it wouldn't be shown.
	 */
	readonly trouble = $derived(
		this.reading === 'failed' ||
			[...this.#missed].some((did) => profiles.get(did) !== null) ||
			(account.status !== 'in' && this.#diarists.some((did) => !unread(did) && !profiles.has(did)))
	);

	/** Read the films, once a visit. After trouble, read again what was missed. */
	async open() {
		if (this.reading === 'reading' || (this.reading === 'done' && !this.trouble)) return;
		this.reading = 'reading';
		this.settled = false;
		this.#missed = new Set();
		let patience: ReturnType<typeof setTimeout> | undefined;
		try {
			const members = await loadMembers();
			this.members = members;
			const ours = async (kind: string) =>
				[...(await reposWith(kind))].filter((did) => members.has(did));
			const [withFilms, withLogs] = await Promise.all([ours(CINE_FILM), ours(CINE_LOG)]);
			this.#diarists = [...new Set([...withFilms, ...withLogs])];
			const left = (kind: string, dids: string[]) =>
				dids.filter((did) => !this.#whole.has(`${kind} ${did}`));
			const filmsLeft = left(CINE_FILM, withFilms);
			this.#unsure = new Set(filmsLeft);
			// Asks again for one that failed, too.
			wantProfiles(this.#diarists);
			// One time for all of it, so two records written "later than now" stay level.
			const now = Date.now();
			patience = setTimeout(() => (this.settled = true), PATIENCE_MS);
			await pool(
				[
					...filmsLeft.map((did) => () => this.#readStatuses(did, now)),
					...left(CINE_LOG, withLogs).map((did) => () => this.#readViewings(did, now))
				],
				LANES,
				(read) => read()
			);
			this.reading = 'done';
		} catch {
			this.reading = 'failed';
		} finally {
			clearTimeout(patience);
			this.settled = true;
		}
	}

	async #readStatuses(did: string, now: number) {
		const { found, whole } = await this.#read(did, CINE_FILM, (uri, value) =>
			readStatus(uri, did, value, now)
		);
		this.#statuses = merge(this.#statuses, did, found, whole);
		if (whole) this.#unsure = new Set([...this.#unsure].filter((one) => one !== did));
	}

	async #readViewings(did: string, now: number) {
		const { found, whole } = await this.#read(did, CINE_LOG, (uri, value) =>
			readViewing(uri, did, value, now)
		);
		this.#viewings = merge(this.#viewings, did, found, whole);
	}

	/** One person's records of one kind, each once by its address, and whether that is all of them. */
	async #read<T>(
		did: string,
		kind: string,
		read: (uri: string, value: unknown) => T | null
	): Promise<{ found: Map<string, T>; whole: boolean }> {
		const found = new Map<string, T>();
		try {
			await everyPage(did, kind, (records) => {
				for (const { uri, value } of records) {
					const one = read(uri, value);
					if (one) found.set(uri, one);
				}
			});
			this.#whole.add(`${kind} ${did}`);
			return { found, whole: true };
		} catch {
			this.#missed = new Set([...this.#missed, did]);
			return { found, whole: false };
		}
	}
}

/**
 * What was known with what was just found for one person. A whole list takes
 * the place of what an earlier try had of it, so a record deleted in between
 * is gone. Part of one adds to it.
 */
function merge<T extends { did: string }>(
	known: ReadonlyMap<string, T>,
	did: string,
	found: ReadonlyMap<string, T>,
	whole: boolean
): ReadonlyMap<string, T> {
	return new Map([...[...known].filter(([, one]) => !whole || one.did !== did), ...found]);
}

export const makeFilms = () => new Films();
export const films = makeFilms();
