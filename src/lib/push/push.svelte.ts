/**
 * Push notifications on this device (docs/push.md): whether it gets them,
 * which kinds, and whose they are.
 *
 * Turning them on asks the browser's permission, subscribes the browser's
 * push service against the site's VAPID key, and hands the subscription to
 * the consumer's database (registry.ts), which keeps it until the device turns
 * them off or its push service says it is gone. Announcements need nothing
 * more. Kinds about one person need the device tied to their account: the
 * site asks their own server for a short-lived signed proof, which the
 * consumer checks within a few seconds. The first time, their server asks
 * them to allow that (account.allowPushing), and they come back here.
 *
 * Signing out lets the device go from that account, so someone else using
 * the browser after them isn't sent what is theirs. If the database can't
 * be reached just then, it is let go on the next visit.
 *
 * It also sends this member's relays: when a line or comment of theirs is
 * kept, the people it mentions or answers are asked to be told
 * (relay.ts), under a proof from their server that it is them. That needs
 * the same permission, so a member who has turned notifications on tells
 * others too.
 */

import { access } from '#lib/atproto/access.svelte.ts';
import { account } from '#lib/atproto/account.svelte.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { own, XrpcError, missingScope } from '#lib/atproto/xrpc.ts';
import type { Db } from '#lib/data/types.ts';
import {
	defaultKinds,
	KINDS,
	PERSONAL,
	PROOF_LIFETIME_S,
	PUSH_AUDIENCE,
	REGISTER_METHOD,
	RELAY_METHOD,
	type Kind
} from './config.ts';
import { isApple, keyBytes, madeWith, reach, type Reach } from './device.ts';
import { relay, register, standing, unregister, type Standing } from './registry.ts';
import { relayItems, type Written } from './relay.ts';

const KEY = typeof __PUSH_KEY__ === 'undefined' ? null : __PUSH_KEY__;

/** Set while away at the person's server allowing proofs, so coming back finishes tying the device. */
const TYING = 'simcluster:push-tying';
/** Set as someone signs out, until the database has let this device go from them. */
const OWED = 'simcluster:push-owed';
/** How long to wait for the consumer to check a proof before saying it is still checking. */
const CHECK_MS = 30_000;

export type PushState =
	/** Not looked yet. */
	| 'unknown'
	/** This device can't be sent notifications (see `reach`). */
	| 'unavailable'
	/** It can, and they are off. */
	| 'off'
	/** The person has blocked notifications for the site in the browser. */
	| 'blocked'
	| 'on';

type Tying = { did: string; kinds: readonly Kind[] };

/** Who is away at their server and the kinds they chose, kept for the tab; null when nobody is. */
function tying(set?: Tying | null): Tying | null {
	try {
		if (set) sessionStorage.setItem(TYING, JSON.stringify(set));
		else if (set === null) sessionStorage.removeItem(TYING);
		const { did, kinds } = JSON.parse(sessionStorage.getItem(TYING) ?? '{}');
		if (typeof did !== 'string' || !Array.isArray(kinds)) return null;
		return { did, kinds: KINDS.filter((k) => kinds.includes(k)) };
	} catch {
		return null;
	}
}

/** Who is still owed this device being let go; null when nobody is. */
function owed(set?: string | null): string | null {
	try {
		if (set) localStorage.setItem(OWED, set);
		else if (set === null) localStorage.removeItem(OWED);
		return localStorage.getItem(OWED);
	} catch {
		return null;
	}
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The service worker's registration, once it is running; null where there is none to wait for. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
	if (!('serviceWorker' in navigator)) return null;
	return Promise.race([navigator.serviceWorker.ready, sleep(10_000).then(() => null)]);
}

export class Push {
	state = $state<PushState>('unknown');
	reach = $state<Reach>('unset');
	/** True on an iPhone or iPad, for the words about the Home Screen. */
	apple = $state(false);
	/** How the server has this device, once asked. */
	standing = $state.raw<Standing | null>(null);
	/** True while something is being done. */
	busy = $state(false);
	/** What went wrong last, in words for the person. */
	error = $state<string | null>(null);

	#sub: PushSubscription | null = null;
	#started = false;
	/** The site's public VAPID key, from the build; null when it has none. */
	#key: string | null;
	/** The last relay proof, kept while it has time left, for whose sign-in. */
	#relayProof: { did: string; token: string; until: number } | null = null;

	constructor(key: string | null = KEY) {
		this.#key = key;
	}

	/** Kinds this device gets. */
	get kinds(): readonly Kind[] {
		return this.standing?.kinds ?? [];
	}

	/** Whether the device is tied to the person signed in now. */
	get mine(): boolean {
		return !!this.standing?.did && this.standing.did === account.did;
	}

	/** Look at how things stand: once a page is open, and again whenever it is worth it. */
	async start() {
		if (typeof window === 'undefined') return;
		const standalone =
			matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;
		const facts = {
			userAgent: navigator.userAgent,
			maxTouchPoints: navigator.maxTouchPoints ?? 0,
			standalone,
			hasPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
			key: this.#key
		};
		this.apple = isApple(facts);
		this.reach = reach(facts);
		if (this.reach !== 'yes') {
			this.state = 'unavailable';
			return;
		}
		if (this.#started) return this.refresh();
		this.#started = true;
		await this.refresh();
		await this.finishTying();
	}

	/**
	 * Back from allowing proofs at their server: tie the device as they chose
	 * before they went. It needs the device looked at and their sign-in picked
	 * up, and either can come last, so it is called after each. If they said
	 * no there, they are not sent to be asked again.
	 */
	async finishTying() {
		const did = account.session?.did;
		const chosen = tying();
		if (!chosen || !did || this.state !== 'on') return;
		tying(null);
		if (chosen.did === did && account.pushing !== 'no') await this.tie(chosen.kinds);
	}

	/** Read the browser's subscription and the server's record of it, and put right what has drifted. */
	async refresh() {
		if (this.reach !== 'yes' || !this.#key) return;
		if (Notification.permission === 'denied') {
			this.state = 'blocked';
			return;
		}
		let sub: PushSubscription | null;
		try {
			const reg = await registration();
			sub = (await reg?.pushManager.getSubscription()) ?? null;
			// Made against a key the site no longer has: nothing can reach it. Start again, keeping its kinds.
			if (sub && !madeWith(sub.options.applicationServerKey, this.#key)) {
				const kinds = (await standing(sub.toJSON()).catch(() => null))?.kinds ?? ['announcements'];
				await unregister(sub.toJSON()).catch(() => {});
				await sub.unsubscribe().catch(() => {});
				sub = null;
				if (reg && Notification.permission === 'granted') {
					sub = await reg.pushManager.subscribe({
						userVisibleOnly: true,
						applicationServerKey: keyBytes(this.#key)
					});
					await register(sub.toJSON(), kinds as Kind[]).catch(() => null);
				}
			}
			// Nothing reaches the browser now, whoever it was tied to.
			if (reg && !sub) owed(null);
		} catch (e) {
			// The browser wouldn't say, or wouldn't subscribe. Turn on asks it again, and says if it fails.
			console.warn('Push', e);
			sub = null;
		}
		this.#sub = sub;
		if (!sub) {
			this.standing = null;
			this.state = 'off';
			return;
		}
		try {
			let now = await standing(sub.toJSON());
			// The server lost it (dropped after failures, say): keep it again, for announcements.
			if (!now) now = await register(sub.toJSON(), ['announcements']);
			this.standing = now;
			await this.#letGo();
			this.state = 'on';
		} catch {
			// The server can't be reached: the browser still has the subscription.
			this.state = 'on';
		}
	}

	/** What turning on gives: for a member, the rooms too. */
	get defaults(): Kind[] {
		return defaultKinds(access().kind === 'member');
	}

	/** Turn notifications on, with these kinds. Has to be called from a press: the browser asks permission. */
	async turnOn(kinds: readonly Kind[] = this.defaults) {
		if (this.busy || this.reach !== 'yes' || !this.#key) return;
		this.busy = true;
		this.error = null;
		let on = false;
		try {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				this.state = permission === 'denied' ? 'blocked' : 'off';
				return;
			}
			const reg = await registration();
			if (!reg) throw new Error('The site’s service worker isn’t running');
			const sub =
				(await reg.pushManager.getSubscription()) ??
				(await reg.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: keyBytes(this.#key)
				}));
			this.#sub = sub;
			this.standing = await register(
				sub.toJSON(),
				kinds.filter((k) => !PERSONAL.includes(k))
			);
			this.state = 'on';
			on = true;
		} catch (e) {
			console.warn('Push', e);
			this.error = 'Notifications couldn’t be turned on just now. Try again in a moment.';
		} finally {
			this.busy = false;
		}
		// Kinds about the person tie the device to them, which waits on its own `busy`.
		if (on && kinds.some((k) => PERSONAL.includes(k))) await this.choose(kinds);
	}

	/** Turn them off on this device. */
	async turnOff() {
		if (this.busy) return;
		this.busy = true;
		this.error = null;
		try {
			const sub =
				this.#sub ?? (await (await registration())?.pushManager.getSubscription()) ?? null;
			if (sub) {
				await unregister(sub.toJSON()).catch(() => {});
				await sub.unsubscribe();
			}
			this.#sub = null;
			this.standing = null;
			this.state = 'off';
		} catch (e) {
			console.warn('Push', e);
			this.error = 'Notifications couldn’t be turned off just now. Try again in a moment.';
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Change which kinds this device gets. A kind about the person needs the
	 * device tied to them: that is asked for here, and the kind is kept only
	 * once a proof has gone in.
	 */
	async choose(kinds: readonly Kind[]) {
		const sub = this.#sub;
		if (!sub) return;
		const wanted = KINDS.filter((k) => kinds.includes(k));
		const personal = wanted.some((k) => PERSONAL.includes(k));
		this.error = null;
		if (personal && !this.mine) {
			if (account.status !== 'in') {
				this.error = 'Sign in first: these are about your account.';
				return;
			}
			return this.tie(wanted);
		}
		this.busy = true;
		try {
			this.standing = await register(sub.toJSON(), wanted);
		} catch (e) {
			console.warn('Push', e);
			this.error = 'That couldn’t be saved just now. Try again in a moment.';
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Tie this device to the person signed in, and give it `kinds`: by
	 * default what it has, and if none of that is about them, what turning
	 * on gives as well. Asks their server for a proof, sending them there
	 * first to allow it if this sign-in can't yet.
	 */
	async tie(kinds?: readonly Kind[]) {
		const sub = this.#sub;
		const session = account.session;
		if (!sub || !session || this.busy) return;
		const has = this.kinds;
		const wanted =
			kinds ??
			KINDS.filter(
				(k) =>
					has.includes(k) || (!has.some((h) => PERSONAL.includes(h)) && this.defaults.includes(k))
			);
		if (account.pushing === 'no') {
			tying({ did: session.did, kinds: wanted });
			// Keeps what isn't about them until they are back, so nothing goes missing meanwhile.
			await register(
				sub.toJSON(),
				wanted.filter((k) => !PERSONAL.includes(k))
			).catch(() => null);
			return account.allowPushing();
		}
		this.busy = true;
		this.error = null;
		try {
			const exp = Math.floor(Date.now() / 1000) + PROOF_LIFETIME_S;
			const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
				query: { aud: PUSH_AUDIENCE, lxm: REGISTER_METHOD, exp }
			});
			this.standing = await register(sub.toJSON(), wanted, { proof: token });
			owed(null);
			// The consumer checks proofs every few seconds.
			const until = Date.now() + CHECK_MS;
			while (this.standing?.checking && Date.now() < until) {
				await sleep(2_000);
				this.standing = (await standing(sub.toJSON()).catch(() => null)) ?? this.standing;
			}
		} catch (e) {
			if (
				e instanceof XrpcError &&
				(missingScope(e.error) || e.status === 401 || e.status === 403)
			) {
				account.cannotPush();
				this.error = 'Your sign-in doesn’t allow this yet. Press again to allow it at your server.';
			} else {
				console.warn('Push', e);
				this.error = 'Your server couldn’t be asked just now. Try again in a moment.';
			}
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Let this device go from whoever signed out, if it is tied to them or
	 * waiting to be, keeping only what isn't about anyone. While the server
	 * can't be reached it stays owed, for the next time the device is looked at.
	 */
	async #letGo() {
		const did = owed();
		const sub = this.#sub;
		if (!did || !sub) return;
		try {
			this.standing ??= await standing(sub.toJSON());
			if (this.standing?.did === did || this.standing?.checking) {
				this.standing = await register(
					sub.toJSON(),
					this.kinds.filter((k) => !PERSONAL.includes(k)),
					{ untie: true }
				);
			}
			owed(null);
		} catch (e) {
			console.warn('Push', e);
		}
	}

	/** Someone signed out: a device tied to them is let go. */
	async signedOut(did: string) {
		if (this.#relayProof?.did === did) this.#relayProof = null;
		// Looked at already, and not subscribed: there is nothing to let go.
		if (!this.#sub && this.state !== 'unknown') return;
		owed(did);
		// While it is still being looked at, refresh() lets it go as it ends.
		if (this.state !== 'unknown') await this.#letGo();
	}

	/**
	 * A line or comment of this member's has been kept: ask for the people
	 * it is about to be told. Quietly does nothing when there
	 * is nobody, or when their sign-in doesn't allow the proof yet. A relay
	 * that fails is let go: the bell still has it.
	 */
	async relayWrite(written: Written, db: Db) {
		const session = account.session;
		if (!session || account.pushing !== 'yes') return;
		const items = relayItems(written, db, group.members ?? [], session.did);
		if (!items.length) return;
		try {
			await relay(await this.#proofForRelay(), items);
		} catch (e) {
			if (
				e instanceof XrpcError &&
				(missingScope(e.error) || e.status === 401 || e.status === 403)
			) {
				account.cannotPush();
			}
			console.warn('Push relay', e);
		}
	}

	/** A relay proof from the member's server, the last one again while it has a minute or more left. */
	async #proofForRelay(): Promise<string> {
		const session = account.session!;
		const now = Date.now();
		const kept = this.#relayProof;
		if (kept && kept.did === session.did && kept.until - now > 60_000) return kept.token;
		const exp = Math.floor(now / 1000) + PROOF_LIFETIME_S;
		const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
			query: { aud: PUSH_AUDIENCE, lxm: RELAY_METHOD, exp }
		});
		this.#relayProof = { did: session.did, token, until: exp * 1000 };
		return token;
	}
}

export const push = new Push();
