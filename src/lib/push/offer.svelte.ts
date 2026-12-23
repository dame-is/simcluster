/**
 * Offering a member notifications, once (docs/push.md, "The card that offers
 * them"): someone who has just joined, after the welcome and before the tour,
 * and anyone else the next time they are here. This has whether it is time,
 * and does what they choose; ./Offer.svelte is the card.
 *
 * It asks how their Bluesky messages stand, and when they joined, only while
 * they haven't answered.
 * Their answer is kept with how far they have got with the tour, in their
 * account, so no other device of theirs asks again.
 */

import { page } from '$app/state';
import { account } from '#lib/atproto/account.svelte.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { choosing, Messages } from '#lib/dm/dm.svelte.ts';
import { guide } from '#lib/tour/guide.svelte.ts';
import { tour } from '#lib/tour/tour.svelte.ts';
import { personal, type defaultKinds } from './config.ts';
import { decided, isNews, keepsOut, waysFor, type Stands, type Way } from './offer.ts';
import { push } from './push.svelte.ts';

type Offered = ReturnType<typeof defaultKinds>[number];

export class Offer {
	readonly messages = new Messages();
	/** Whether the card is up. */
	up = $state(false);
	/** Whether messages have been asked for from the card, so it says what is in their way. */
	tried = $state(false);
	/** Whether they are back from allowing it at their server, and what they chose is being turned on. */
	#back = $state(false);
	/** What they last asked to have them by. */
	#picked = $state.raw<readonly Way[]>(['bluesky']);
	/** What they could pick from when they pressed, until that is done, so one that comes on meanwhile stays in sight. */
	#shown = $state.raw<Way[] | null>(null);
	/** Whose messages have been looked at. */
	#looked = $state<string | null>(null);
	#turn = 0;

	/**
	 * Who to find out about: a member who hasn't answered, where the card could
	 * come up. Derived, so that it is news only when it changes: looking again
	 * while the card is up would lose its place.
	 */
	readonly who: string | null = $derived(
		account.status === 'in' && guide.known && !tour.record.notices && !keepsOut(page.url.pathname)
			? account.did
			: null
	);

	get #stands(): Stands {
		return {
			from: this.messages.from,
			now: this.messages.now,
			reach: push.reach,
			state: push.state
		};
	}

	/** Whether both have been looked at, for whoever that is. */
	get #known(): boolean {
		return !!this.who && this.#looked === this.who && push.state !== 'unknown';
	}

	get ways(): Way[] {
		return this.#shown ?? waysFor(this.#stands);
	}

	/** Whether they have some on already: one way worked, and the other hasn't yet. */
	get some(): boolean {
		return decided(this.#stands);
	}

	/** Whether they asked for this device and the browser's answer was no. */
	get refused(): boolean {
		return push.state === 'blocked' && this.#picked.includes('device');
	}

	/** Whether notifications came in after they joined. */
	get news(): boolean {
		return isNews(group.confirmedAt);
	}

	/** Whether the card has something to offer now, and only waits its turn. */
	get due(): boolean {
		if (!this.who) return false;
		if (this.#back) return true;
		return this.#known && !decided(this.#stands) && this.ways.length > 0;
	}

	/** Whether it is up or about to be: what comes after it waits. */
	get first(): boolean {
		return this.up || this.due;
	}

	/** Look at how things stand for them, or finish what they went to their server to allow. */
	async look(did: string | null) {
		const turn = ++this.#turn;
		this.#looked = null;
		this.#picked = ['bluesky'];
		this.#back = this.tried = !!did && choosing(did);
		await Promise.all([
			this.messages.start(did),
			// Arrival may have read it already (src/lib/ui/Arrival.svelte).
			did && group.confirmedAt === undefined ? group.loadConfirmedAt() : null
		]);
		if (turn !== this.#turn) return;
		this.#looked = did;
		this.#back = false;
		if (this.tried) this.#settle();
	}

	/** They have some already, from Settings or another device: there is nothing to ask. */
	settled() {
		if (!this.up && this.#known && decided(this.#stands)) tour.answerNotices();
	}

	/** One way or both. Has to be called from the press itself: for this device, the browser asks permission. */
	async turnOn(ways: readonly Way[], kinds: readonly Offered[]) {
		const [bluesky, device] = [ways.includes('bluesky'), ways.includes('device')];
		this.#shown = this.ways;
		this.#picked = ways;
		if (bluesky) this.tried = true;
		try {
			if (bluesky && device && account.pushing === 'no') {
				// Turning on the device sends them to their server for what is about them, and from
				// there both are finished. With nothing about them, or no from the browser, it doesn't.
				this.messages.hold(kinds);
				await push.turnOn(kinds);
				if (push.state !== 'on' || !kinds.some(personal)) await this.messages.choose(kinds);
			} else {
				await Promise.all([
					device ? push.turnOn(kinds) : null,
					bluesky ? this.messages.choose(kinds) : null
				]);
			}
		} finally {
			this.#shown = null;
		}
		this.#settle();
	}

	/** Have the consumer try to message them once more. */
	async again() {
		await this.messages.choose(this.messages.now?.kinds ?? []);
		this.#settle();
	}

	/** Answered, one way or the other. */
	close() {
		this.up = false;
		tour.answerNotices();
	}

	/** Done, once nothing is in the way of what they asked for. A no to the browser is an answer, if they have messages. */
	#settle() {
		const now = this.messages.now;
		const bluesky = !!now?.kinds.length && now.standing === 'ok' && !this.messages.error;
		const device = !push.error && (push.state === 'on' || bluesky);
		if (this.#picked.every((way) => (way === 'bluesky' ? bluesky : device))) this.close();
	}
}

export const offer = new Offer();
