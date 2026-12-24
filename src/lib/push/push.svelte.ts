/**
 * Push notifications on this device (docs/push.md): whether it gets them,
 * which kinds, and whose they are.
 *
 * Turning them on asks the browser's permission, subscribes the browser's
 * push service against the site's VAPID key, and hands the subscription to
 * the consumer's database (registry.ts). Kinds about one person also need the
 * device tied to their account: their own server signs a short-lived proof,
 * which the consumer checks within a few seconds. The first time, their
 * server asks them to allow that (account.allowPushing), and they come back
 * here.
 *
 * Signing out lets the device go from that account, so someone else using
 * the browser after them isn't sent what is theirs. If the database can't
 * be reached just then, it is let go on the next visit.
 *
 * It also sends this member's relays (relay.ts): asks for the people
 * something of theirs mentions or answers to be told, and says which room it
 * was in for whoever asked for everything there, under the same permission.
 * Where their sign-in doesn't have it, who wasn't told is kept
 * (`untold`), and AskToTell.svelte offers to allow it under what they wrote.
 * A report of theirs is passed on to the group's admins and moderators the
 * same way, and the report form offers it (`untoldReport`).
 */

import { access } from '#lib/atproto/access.svelte.ts';
import { account } from '#lib/atproto/account.svelte.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { powersOf } from '#lib/atproto/moderation.ts';
import { own, XrpcError, missingScope } from '#lib/atproto/xrpc.ts';
import type { Db } from '#lib/data/types.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	anyWaits,
	atApple,
	defaultKinds,
	KINDS,
	personal,
	PROOF_LIFETIME_S,
	PUSH_AUDIENCE,
	REGISTER_METHOD,
	RELAY_FRESH_MS,
	RELAY_METHOD,
	type AboutItem,
	type Kind,
	type NewsRoom,
	type RelayItem,
	type ReportItem
} from './config.ts';
import { isApple, keyBytes, madeWith, reach, type Reach } from './device.ts';
import {
	PushServerError,
	relay,
	register,
	standing,
	unregister,
	type Standing
} from './registry.ts';
import { newsRoom, relayItems, reportItems, type Written } from './relay.ts';

const KEY = typeof __PUSH_KEY__ === 'undefined' ? null : __PUSH_KEY__;

/** Set while away at the person's server allowing proofs, so coming back finishes tying the device. */
const TYING = 'simcluster:push-tying';
/** Set as someone signs out, until the database has let this device go from them. */
const OWED = 'simcluster:push-owed';
/** Who wasn't told of a line because the writer's sign-in doesn't allow it, kept in this tab while they go and allow it. */
const UNTOLD = 'simcluster:push-untold';
/** The same, for something they reported. */
const UNTOLD_REPORT = 'simcluster:push-untold-report';
/** Set for someone who would rather not be asked about it again under what they write. */
const DONT_ASK = 'simcluster:push-dont-ask';
/** How long to wait before each further try at a relay that failed. */
const RELAY_AGAIN_MS = [2_000, 15_000];
/** How long to wait for the consumer to check a proof before saying it is still checking. */
const CHECK_MS = 30_000;

export type PushState =
	/** Not looked yet. */
	| 'unknown'
	| 'unavailable'
	/** It can, and they are off. */
	| 'off'
	/** The person has blocked notifications for the site in the browser. */
	| 'blocked'
	| 'on';

type Tying = { did: string; kinds: readonly Kind[] };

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

function owed(set?: string | null): string | null {
	try {
		if (set) localStorage.setItem(OWED, set);
		else if (set === null) localStorage.removeItem(OWED);
		return localStorage.getItem(OWED);
	} catch {
		return null;
	}
}

/** People still to be told of something, and of whose. No words: a relay has none. */
type Untold = { did: string; at: number; items: (AboutItem | ReportItem)[] };

function untoldKept(key: string, set?: Untold | null): Untold | null {
	try {
		if (set) sessionStorage.setItem(key, JSON.stringify(set));
		else if (set === null) sessionStorage.removeItem(key);
		const kept = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Untold | null;
		return kept && typeof kept.did === 'string' && Array.isArray(kept.items) ? kept : null;
	} catch {
		return null;
	}
}

function dontAsk(set?: true): boolean {
	try {
		if (set) localStorage.setItem(DONT_ASK, '1');
		return localStorage.getItem(DONT_ASK) === '1';
	} catch {
		return false;
	}
}

/** Whether something that failed might work if it is tried again: the network, a server in trouble, or too much at once. */
const mayPass = (e: unknown) =>
	!(e instanceof XrpcError || e instanceof PushServerError) || e.status >= 500 || e.status === 429;

const refusedScope = (e: unknown) =>
	e instanceof XrpcError && (missingScope(e.error) || e.status === 401 || e.status === 403);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
	busy = $state(false);
	error = $state<string | null>(null);

	#sub: PushSubscription | null = null;
	#started = false;
	/** Whether a proof is on its way to the database, whose answer would say the device is somebody's. */
	#proving = false;
	#key: string | null;
	/** The last relay proof, kept while it has time left, for whose sign-in. */
	#relayProof: { did: string; token: string; until: number } | null = null;

	constructor(key: string | null = KEY) {
		this.#key = key;
	}

	get kinds(): readonly Kind[] {
		return this.standing?.kinds ?? [];
	}

	/** The kinds sent to this device that no tab hears of when they come: Apple's go straight to the screen. */
	get unheard(): readonly Kind[] {
		return this.standing && atApple(this.#sub?.endpoint) ? this.kinds : [];
	}

	/** Whether the device is tied to the person signed in now. */
	get mine(): boolean {
		return !!this.standing?.did && this.standing.did === account.did;
	}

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
		void this.#tellUntold();
		// Still tied to someone whose sign-in ran out here before this one.
		const before = this.standing?.did;
		if (did && before && before !== did) await this.signedOut(before);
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

	get defaults(): Kind[] {
		return defaultKinds(access().kind === 'member', powersOf(group.standing).read);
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
				kinds.filter((k) => !personal(k))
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
		if (on && kinds.some(personal)) await this.choose(kinds);
	}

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
			if (anyWaits(this.kinds)) settings.set({ roomPushes: null });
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
	 * Change which kinds this device gets. A kind about the person is kept only
	 * once a proof has gone in.
	 */
	async choose(kinds: readonly Kind[]) {
		const sub = this.#sub;
		if (!sub) return;
		const wanted = KINDS.filter((k) => kinds.includes(k));
		this.error = null;
		if (wanted.some(personal) && !this.mine) {
			if (account.status !== 'in') {
				this.error = 'Sign in first: these are about your account.';
				return;
			}
			return this.tie(wanted);
		}
		this.busy = true;
		try {
			const had = anyWaits(this.kinds);
			this.standing = await register(sub.toJSON(), wanted);
			// Another device of theirs that still has it says so again (here.svelte.ts).
			if (had && !anyWaits(wanted)) settings.set({ roomPushes: null });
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
	 * on gives as well.
	 */
	async tie(kinds?: readonly Kind[]) {
		const sub = this.#sub;
		const session = account.session;
		if (!sub || !session || this.busy) return;
		const has = this.kinds;
		const wanted =
			kinds ??
			KINDS.filter((k) => has.includes(k) || (!has.some(personal) && this.defaults.includes(k)));
		if (account.pushing === 'no') {
			tying({ did: session.did, kinds: wanted });
			// Keeps what isn't about them until they are back, so nothing goes missing meanwhile.
			await register(
				sub.toJSON(),
				wanted.filter((k) => !personal(k))
			).catch(() => null);
			return account.allowPushing();
		}
		/** Whether they have signed out since, so that the device must not become theirs. */
		const gone = () => account.session !== session;
		this.busy = true;
		this.error = null;
		try {
			const exp = Math.floor(Date.now() / 1000) + PROOF_LIFETIME_S;
			const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
				query: { aud: PUSH_AUDIENCE, lxm: REGISTER_METHOD, exp }
			});
			if (gone()) return;
			this.#proving = true;
			this.standing = await register(sub.toJSON(), wanted, { proof: token });
			this.#proving = false;
			if (gone()) {
				// Signed out here, which left it to this, or in another tab.
				owed(session.did);
				return await this.#letGo();
			}
			owed(null);
			// The consumer checks proofs every few seconds.
			const until = Date.now() + CHECK_MS;
			while (this.standing?.checking && Date.now() < until) {
				await sleep(2_000);
				const now = await standing(sub.toJSON()).catch(() => null);
				if (gone()) return;
				this.standing = now ?? this.standing;
			}
		} catch (e) {
			if (gone()) {
				// It may have gone in all the same: the next visit looks.
				if (this.#proving) owed(session.did);
				return;
			}
			if (refusedScope(e)) {
				account.cannotPush();
				this.error = 'Your sign-in doesn’t allow this yet. Press again to allow it at your server.';
			} else {
				console.warn('Push', e);
				this.error = 'Your server couldn’t be asked just now. Try again in a moment.';
			}
		} finally {
			this.#proving = false;
			this.busy = false;
		}
	}

	/**
	 * Let this device go from whoever signed out, keeping only what isn't about
	 * anyone. While the server can't be reached it stays owed.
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
					this.kinds.filter((k) => !personal(k)),
					{ untie: true }
				);
			}
			owed(null);
		} catch (e) {
			console.warn('Push', e);
		}
	}

	async signedOut(did: string) {
		if (this.#relayProof?.did === did) this.#relayProof = null;
		this.#keepUntold(null);
		this.#keepUntoldReport(null);
		// Looked at already, and not subscribed: there is nothing to let go.
		if (!this.#sub && this.state !== 'unknown') return;
		owed(did);
		// While it is still being looked at, refresh() lets it go as it ends, and tie() while a
		// proof is on its way in. If that never answers, the next visit does.
		if (this.state !== 'unknown' && !this.#proving) await this.#letGo();
	}

	/**
	 * Something of this member's has been kept in the rooms: ask for the people
	 * it is about to be told, and whoever asked for everything in its room. When
	 * their sign-in doesn't allow the proof, who wasn't told is kept instead,
	 * for AskToTell.svelte to offer it.
	 */
	async relayWrite(written: Written, db: Db) {
		const session = account.session;
		if (!session) return;
		const about = relayItems(written, db, group.members ?? [], session.did);
		const news = { why: 'news', room: newsRoom(written) } as const;
		await this.#relay(session.did, [...about, news], Date.now());
	}

	/** The same for a room with a space of its own, where nothing is about anyone (Rainshare, Photos). */
	async relayNews(room: NewsRoom) {
		const did = account.session?.did;
		if (did) await this.#relay(did, [{ why: 'news', room }], Date.now());
	}

	/**
	 * This member has reported something, and the group's host has it: ask for
	 * the group's admins and moderators to be told that there is a report. The
	 * report stands whatever comes of this.
	 */
	async relayReport(report: { subject: string; href: string | null }) {
		const did = account.session?.did;
		if (!did) return;
		const at = Date.now();
		if (!group.members) await group.loadMembers();
		const items = reportItems(report, group.members ?? [], did, at);
		if (items.length) await this.#relay(did, items, at);
	}

	/** Say that this member is on the site, so that nothing they could have seen in a room is sent (here.svelte.ts). */
	async sayHere() {
		const did = account.session?.did;
		if (did) await this.#relay(did, [{ why: 'here' }], Date.now());
	}

	/**
	 * Whoever wasn't told of what this member wrote, because their sign-in
	 * doesn't allow it: empty when there is nobody, or they said not to ask.
	 */
	untold = $state.raw<readonly AboutItem[]>([]);
	/** Whether the group's moderators weren't told of what this member reported last, because their sign-in doesn't allow it. */
	untoldReport = $state(false);

	/** They would rather not be asked: Notifications under Settings still offers it. */
	dontAsk() {
		dontAsk(true);
		this.#keepUntold(null);
	}

	#keepUntold(kept: Untold | null) {
		untoldKept(UNTOLD, kept);
		this.untold = (kept?.items ?? []).filter((item) => item.why !== 'report');
	}

	#keepUntoldReport(kept: Untold | null) {
		untoldKept(UNTOLD_REPORT, kept);
		this.untoldReport = !!kept;
	}

	/** Back from allowing it: whoever wasn't told of a line or a report in the last few minutes is told now. */
	async #tellUntold() {
		const did = account.session?.did;
		if (!did || account.pushing === 'no') return;
		const waiting = [untoldKept(UNTOLD), untoldKept(UNTOLD_REPORT)];
		this.#keepUntold(null);
		this.#keepUntoldReport(null);
		for (const kept of waiting) {
			if (kept?.did === did && Date.now() - kept.at < RELAY_FRESH_MS)
				await this.#relay(did, kept.items, kept.at);
		}
	}

	/** Send a relay, trying again a little later when it fails for a reason that may pass. */
	async #relay(did: string, items: RelayItem[], at: number) {
		const untold = () => {
			const about = items.filter((item): item is AboutItem | ReportItem => 'to' in item);
			if (!about.length) return;
			if (about[0].why === 'report') this.#keepUntoldReport({ did, items: about, at });
			else if (!dontAsk()) this.#keepUntold({ did, items: about, at });
		};
		for (let tried = 0; account.session?.did === did; tried++) {
			if (account.pushing === 'no') return untold();
			try {
				return await relay(await this.#proofForRelay(), items);
			} catch (e) {
				console.warn('Push relay', e);
				if (refusedScope(e)) {
					account.cannotPush();
					return untold();
				}
				if (!mayPass(e) || tried >= RELAY_AGAIN_MS.length) return;
				await sleep(RELAY_AGAIN_MS[tried]);
			}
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
