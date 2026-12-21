import { account } from '#lib/atproto/account.svelte.ts';
import { missingScope, own, XrpcError } from '#lib/atproto/xrpc.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { Poem } from '#lib/data/types.ts';
import { ANISOTA_POEM } from '#lib/atproto/config.ts';
import { anisotaRecord, anisotaUri, rkeyOf } from './anisota.ts';

/**
 * "Put it on Anisota too": copying a poem of the member's own into their
 * public repo as Anisota's poem record (./anisota.ts), and noting on the
 * poem where the copy is.
 *
 * The first time, their sign-in may not be allowed to write Anisota's
 * record: they go to their server to allow it, and when they come back to
 * Post Poetry the copy they asked for is made (`PENDING`), as declaring an
 * app on the Settings page does (src/lib/clients/declaration.svelte.ts).
 */

/** In this tab only, while it is away allowing the permission: the poem to copy once back. */
const PENDING = 'simcluster:poem-to-anisota';
/** How long that waits for them to come back. */
const PENDING_MS = 15 * 60_000;

function keepPending(id: string) {
	try {
		sessionStorage.setItem(PENDING, JSON.stringify({ id, at: Date.now() }));
	} catch {
		// They will press it again once back.
	}
}

function takePending(): string | null {
	try {
		const raw = sessionStorage.getItem(PENDING);
		sessionStorage.removeItem(PENDING);
		const kept: unknown = JSON.parse(raw ?? 'null');
		if (!kept || typeof kept !== 'object') return null;
		const { id, at } = kept as Record<string, unknown>;
		return typeof id === 'string' && typeof at === 'number' && Date.now() - at < PENDING_MS
			? id
			: null;
	} catch {
		return null;
	}
}

export type Copying = 'copying' | 'failed';

class ToAnisota {
	/** Poems being copied now, or whose copy failed, by id. */
	state = $state<Record<string, Copying>>({});

	#resumed = false;

	/** Whether a poem is the member's own, and so theirs to copy. */
	mine(poem: Poem): boolean {
		return !!account.did && poem.by.id === account.did;
	}

	/**
	 * Copy one of the member's poems to Anisota, or write the copy again. When
	 * their sign-in may not, they go to their server to allow it first, and
	 * it is made when they come back.
	 */
	async copy(poem: Poem) {
		const session = account.session;
		if (!session || !this.mine(poem) || this.state[poem.id] === 'copying') return;
		if (account.anisota === 'no') {
			keepPending(poem.id);
			await account.allowAnisota();
			return;
		}
		const rkey = rkeyOf(poem.id);
		this.state = { ...this.state, [poem.id]: 'copying' };
		try {
			await own(session, 'com.atproto.repo.putRecord', {
				body: {
					repo: session.did,
					collection: ANISOTA_POEM,
					rkey,
					record: anisotaRecord(poem)
				}
			});
			if (account.session !== session) return;
			await store.sharedPoem(poem.id, { anisota: anisotaUri(session.did, rkey) });
			const { [poem.id]: _, ...rest } = this.state;
			this.state = rest;
		} catch (e) {
			if (account.session !== session) return;
			if (e instanceof XrpcError && (missingScope(e.error) || e.status === 403)) {
				// Not allowed after all: the button now says so, and asks.
				account.cannotAnisota();
				const { [poem.id]: _, ...rest } = this.state;
				this.state = rest;
				return;
			}
			console.warn('Poem to Anisota', e);
			this.state = { ...this.state, [poem.id]: 'failed' };
		}
	}

	/**
	 * Back from allowing it: copy the poem they asked for, once the rooms
	 * have been read and it is there, unless their server said no.
	 */
	resume(poems: readonly Poem[]) {
		if (this.#resumed || !store.settled) return;
		this.#resumed = true;
		const id = takePending();
		const poem = id ? poems.find((p) => p.id === id) : undefined;
		if (poem && account.anisota !== 'no') void this.copy(poem);
	}
}

export const toAnisota = new ToAnisota();
