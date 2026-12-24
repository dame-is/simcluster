/**
 * Turning Bluesky messages on and off from Settings (docs/messages.md).
 *
 * The person's own server signs a short-lived proof that it is them, the
 * same one that ties a device to an account for push, so there is nothing
 * more to allow. It goes to the consumer's database with what they want, and
 * the consumer answers in a few seconds, once it has tried to message them.
 * Only they get the answer: the database gives it to whoever holds the
 * ticket, and nothing says whether anyone else has messages on.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { own, XrpcError, missingScope } from '#lib/atproto/xrpc.ts';
import { PROOF_LIFETIME_S, PUSH_AUDIENCE, REGISTER_METHOD } from '#lib/push/config.ts';
import { call } from '#lib/push/registry.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	MESSAGE_KINDS,
	messageWaits,
	readAnswer,
	readHandle,
	type Messaged,
	type MessageKind
} from './dm.ts';

/** Set while away at the person's server allowing proofs, so coming back turns on what they chose. */
const CHOSEN = 'simcluster:messages-chosen';
/** How often the answer is asked for, and for how long. The consumer gives up on an ask after 20 seconds. */
const LOOK_MS = 1_500;
const ANSWER_MS = 40_000;

type Chosen = { did: string; kinds: readonly MessageKind[] };

function chosen(set?: Chosen | null): Chosen | null {
	try {
		if (set) sessionStorage.setItem(CHOSEN, JSON.stringify(set));
		else if (set === null) sessionStorage.removeItem(CHOSEN);
		const { did, kinds } = JSON.parse(sessionStorage.getItem(CHOSEN) ?? '{}');
		if (typeof did !== 'string' || !Array.isArray(kinds)) return null;
		return { did, kinds: MESSAGE_KINDS.filter((k) => kinds.includes(k)) };
	} catch {
		return null;
	}
}

/** Whether this person is back from allowing proofs, with what they chose still to be asked for. */
export const choosing = (did: string) => chosen()?.did === did;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Messages {
	/** The handle they come from, or null while none are being sent, when the site doesn't offer them. */
	from = $state<string | null>(null);
	/** What the person has on, or null until that is known. */
	now = $state.raw<Messaged | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);
	/** Whose sign-in this is about. Someone else's answer that comes late is dropped. */
	#did: string | null = null;

	/** Look at how things stand for whoever is signed in, or finish what they went to their server to allow. */
	async start(did: string | null) {
		this.#did = did;
		this.now = null;
		this.error = null;
		this.busy = false;
		if (!did) return;
		const from = readHandle(await call('dm_from', {}).catch(() => null));
		if (this.#did !== did) return;
		this.from = from;
		if (!from) return;
		const before = chosen();
		if (before) chosen(null);
		if (account.pushing === 'no') this.now = { kinds: [], standing: 'new' };
		else await this.#ask(before?.did === did ? before.kinds : null);
	}

	/** Have them about `kinds`, or none of them. The same again has the consumer try once more. */
	async choose(kinds: readonly MessageKind[]) {
		if (this.busy || !this.#did) return;
		if (account.pushing === 'no') {
			chosen({ did: this.#did, kinds });
			return account.allowPushing();
		}
		await this.#ask(kinds);
	}

	/**
	 * Keep what they chose for when they are back from their server, where
	 * something else is about to send them: turning on this device as well
	 * (src/lib/push/offer.svelte.ts). One trip allows both.
	 */
	hold(kinds: readonly MessageKind[]) {
		if (this.#did && account.pushing === 'no') chosen({ did: this.#did, kinds });
	}

	async #ask(kinds: readonly MessageKind[] | null) {
		const did = this.#did;
		const session = account.session;
		if (!session || session.did !== did) return;
		const gone = () => this.#did !== did;
		this.busy = true;
		this.error = null;
		try {
			const exp = Math.floor(Date.now() / 1000) + PROOF_LIFETIME_S;
			const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
				query: { aud: PUSH_AUDIENCE, lxm: REGISTER_METHOD, exp }
			});
			if (gone()) return;
			const ticket = await call<string>('dm_ask', { p_proof: token, p_kinds: kinds });
			let answer: ReturnType<typeof readAnswer> = null;
			const until = Date.now() + ANSWER_MS;
			while (!answer && Date.now() < until) {
				await sleep(LOOK_MS);
				if (gone()) return;
				answer = readAnswer(await call('dm_answer', { p_ticket: ticket }).catch(() => null));
			}
			if (gone()) return;
			if (answer && answer !== 'failed') {
				this.now = answer;
				// Every browser they use says when they are here, then (src/lib/push/here.svelte.ts).
				const waits = messageWaits(answer.kinds) && answer.standing !== 'stopped';
				if (waits !== settings.roomMessages) settings.set({ roomMessages: waits || null });
			} else this.error = 'That didn’t go through. Try again in a moment.';
		} catch (e) {
			if (gone()) return;
			if (
				e instanceof XrpcError &&
				(missingScope(e.error) || e.status === 401 || e.status === 403)
			) {
				account.cannotPush();
				this.now ??= { kinds: [], standing: 'new' };
				if (kinds) this.error = 'Press again to allow it at your server.';
			} else {
				console.warn('Messages', e);
				this.error = 'That didn’t go through. Try again in a moment.';
			}
		} finally {
			if (!gone()) this.busy = false;
		}
	}
}
