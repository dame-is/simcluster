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
 * the browser after them isn't sent what is theirs.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { own, XrpcError, missingScope } from '#lib/atproto/xrpc.ts';
import {
	KINDS,
	PERSONAL,
	PROOF_LIFETIME_S,
	PUSH_AUDIENCE,
	REGISTER_METHOD,
	type Kind
} from './config.ts';
import { isApple, keyBytes, madeWith, reach, type Reach } from './device.ts';
import { register, standing, unregister, type Standing } from './registry.ts';

const KEY = typeof __PUSH_KEY__ === 'undefined' ? null : __PUSH_KEY__;

/** Set while away at the person's server allowing proofs, so coming back finishes tying the device. */
const TYING = 'simcluster:push-tying';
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

function tying(set?: boolean): boolean {
	try {
		if (set === true) sessionStorage.setItem(TYING, '1');
		else if (set === false) sessionStorage.removeItem(TYING);
		return sessionStorage.getItem(TYING) === '1';
	} catch {
		return false;
	}
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The service worker's registration, once it is running; null where there is none to wait for. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
	if (!('serviceWorker' in navigator)) return null;
	return Promise.race([navigator.serviceWorker.ready, sleep(10_000).then(() => null)]);
}

class Push {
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
			key: KEY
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
		// Back from allowing proofs at their server: finish what was started.
		if (tying() && this.state === 'on') {
			tying(false);
			await this.tie();
		}
	}

	/** Read the browser's subscription and the server's record of it, and put right what has drifted. */
	async refresh() {
		if (this.reach !== 'yes' || !KEY) return;
		if (Notification.permission === 'denied') {
			this.state = 'blocked';
			return;
		}
		const reg = await registration();
		let sub = (await reg?.pushManager.getSubscription()) ?? null;
		// Made against a key the site no longer has: nothing can reach it. Start again, keeping its kinds.
		if (sub && !madeWith(sub.options.applicationServerKey, KEY)) {
			const kinds = (await standing(sub.toJSON()).catch(() => null))?.kinds ?? ['announcements'];
			await unregister(sub.toJSON()).catch(() => {});
			await sub.unsubscribe().catch(() => {});
			sub = null;
			if (reg && Notification.permission === 'granted') {
				sub = await reg.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: keyBytes(KEY)
				});
				await register(sub.toJSON(), kinds as Kind[]).catch(() => null);
			}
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
			this.state = 'on';
		} catch {
			// The server can't be reached: the browser still has the subscription.
			this.state = 'on';
		}
	}

	/** Turn notifications on, with these kinds. Has to be called from a press: the browser asks permission. */
	async turnOn(kinds: readonly Kind[] = ['announcements']) {
		if (this.busy || this.reach !== 'yes' || !KEY) return;
		this.busy = true;
		this.error = null;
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
					applicationServerKey: keyBytes(KEY)
				}));
			this.#sub = sub;
			this.standing = await register(
				sub.toJSON(),
				kinds.filter((k) => !PERSONAL.includes(k))
			);
			this.state = 'on';
			if (kinds.some((k) => PERSONAL.includes(k))) await this.choose(kinds);
		} catch (e) {
			console.warn('Push', e);
			this.error = 'Notifications couldn’t be turned on just now. Try again in a moment.';
		} finally {
			this.busy = false;
		}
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
	 * Tie this device to the person signed in, and give it `kinds` (by
	 * default what it has, plus every kind about them). Asks their server for
	 * a proof, sending them there first to allow it if this sign-in can't yet.
	 */
	async tie(kinds?: readonly Kind[]) {
		const sub = this.#sub;
		const session = account.session;
		if (!sub || !session || this.busy) return;
		const wanted = kinds ?? KINDS.filter((k) => this.kinds.includes(k) || PERSONAL.includes(k));
		if (account.pushing === 'no') {
			tying(true);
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

	/** Let this device go from whoever it is tied to, keeping only what isn't about anyone. */
	async untie() {
		const sub = this.#sub;
		if (!sub || !this.standing?.did) return;
		this.standing = await register(
			sub.toJSON(),
			this.kinds.filter((k) => !PERSONAL.includes(k)),
			{ untie: true }
		).catch(() => this.standing);
	}

	/** Someone signed out: a device tied to them is let go. */
	async signedOut(did: string) {
		if (this.standing?.did === did) await this.untie();
	}
}

export const push = new Push();
