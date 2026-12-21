/**
 * Signing in, with atproto OAuth: the person's own server (their PDS) asks
 * them whether to let this site act for them, and with what permissions
 * (src/lib/atproto/config.ts lists them). There are two ways the site does
 * it (docs/backend-oauth.md), and which a new sign-in takes is decided when
 * the site is built (`__AUTH_MODE__`, vite.config.ts):
 *
 * - As a browser-only client: the session lives in this browser's
 *   IndexedDB, bound to a key that cannot be read out of it, and nothing
 *   passes through a server of ours.
 * - Through the site's own server, as a confidential client
 *   (src/lib/atproto/backend-session.ts): the tokens stay on the server, the
 *   browser holds a cookie its scripts can't read, and requests to the
 *   person's server go through the site's. These sign-ins last far longer.
 *
 * A sign-in of either kind keeps working whichever way new ones go. Signing
 * in as the group, below, is always the browser client.
 *
 * The OAuth library is loaded only when it is needed: to sign in, to come
 * back from signing in, or to pick up a session this browser already has.
 * A visitor who never signs in never downloads it.
 *
 * An admin or moderator can also sign in as the group, at the group's host,
 * to act for it (`signInAsGroup`). That is a second session, kept beside
 * their own and never in place of it, and only for them: it is picked up
 * only while the person who made it is signed in, and goes when they sign
 * out. The library keeps one "current" account per browser, the last one
 * used, so the person's own session is always picked up by their DID.
 *
 * A sign-in is let go only when it is over: run out or revoked at their
 * server, or no longer in this browser. Their server not answering, the
 * library not loading, or a trip to their server that does not come back
 * with anything (they pressed Deny, say) leaves whoever was signed in here
 * signed in, and the page tries again to pick them up. Every new sign-in
 * means their server's permission screen again, so one is never thrown away
 * for a failure that would have passed.
 */

import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser';
import { goto } from '$app/navigation';
import { profiles, wantProfiles } from '#lib/directory/profiles.svelte.ts';
import { PART_SCOPES, type Part } from './backend.ts';
import {
	endServerSession,
	goSignIn,
	hasSignedInHint,
	probeServerSession,
	readSignInError,
	serverSession
} from './backend-session.ts';
import { CALLBACK_PATH, isLoopback, webClientMetadata } from './client-metadata.ts';
import { ALL_SCOPE, GROUP, MODERATE_SCOPES, SCOPE, SCOPES } from './config.ts';
import {
	asksFor,
	grantsAnnouncing,
	grantsDeclaring,
	grantsFiling,
	grantsFollowing,
	grantsNotifying,
	grantsOptingOut,
	grantsPosting,
	grantsReacting,
	grantsReadingMutes
} from './scope.ts';
import type { Session } from './session.ts';

/** This browser's signed-in account, and the permissions asked for when it signed in. */
const KEY = 'simcluster:account';

/**
 * Who turns a handle into an account before signing in. A browser cannot ask
 * DNS itself, so this is Bluesky's public API, the same place the Directory
 * reads profiles from: it learns the handle being signed in with.
 */
const HANDLE_RESOLVER = 'https://public.api.bsky.app';

/** `via` is `server` for a sign-in through the site's server. */
type Kept = { did: string; scope: string; via?: 'server' };

/**
 * How long to wait before trying again to pick up a sign-in that could not
 * be picked up, try by try, in milliseconds. The last is kept for every try
 * after. Coming back online, or back to the tab, tries again at once.
 */
const AGAIN = [2e3, 5e3, 15e3, 30e3, 60e3, 120e3, 300e3];

/**
 * Tries again before the page stops waiting and shows the person as signed
 * out, still trying. Until then the header shows the face it expects.
 */
const PATIENCE = 2;

/**
 * Set while this tab is away at the person's server having asked for
 * posting, liking and reposting, or following and blocking (signing in with
 * them, or allowing them later), for publishing their Aturi declaration,
 * for posting announcements, for reading their Bluesky notifications, for
 * opting out of Crossings or for seeing whom they mute, so that the page
 * knows what it asked for when it comes back. In this tab only: it lasts the trip there and back,
 * and no longer.
 */
const ASKING_POST = 'simcluster:asking-post';
const ASKING_REACT = 'simcluster:asking-react';
const ASKING_FOLLOW = 'simcluster:asking-follow';
const ASKING_DECLARE = 'simcluster:asking-declare';
const ASKING_ANNOUNCE = 'simcluster:asking-announce';
const ASKING_NOTIFY = 'simcluster:asking-notify';
const ASKING_OPTOUT = 'simcluster:asking-optout';
const ASKING_MUTES = 'simcluster:asking-mutes';
const ASKING_FILE = 'simcluster:asking-file';

/**
 * Set while this tab is away at the group's host, signing in as the group
 * for an admin or moderator. Same tab, same trip, as the ones above.
 */
const ASKING_GROUP = 'simcluster:asking-group';

/**
 * Set while this tab is away signing in through the site's server, which
 * sends it back to the page it left rather than to CALLBACK_PATH. Same tab,
 * same trip.
 */
const ASKING_SERVER = 'simcluster:asking-server';

/**
 * A sign-in as the group that this browser keeps, and whose it is: the DID
 * of the person who was signed in when they made it, and what the group's
 * host granted. It is picked up again only for that person, and let go
 * when they sign out, so someone else signing in on the same browser never
 * finds themselves able to act as the group.
 */
const AS_GROUP = 'simcluster:as-group';

type AsGroup = { by: string; scope: string };

function readAsGroup(): AsGroup | null {
	try {
		const raw: unknown = JSON.parse(localStorage.getItem(AS_GROUP) ?? 'null');
		if (!raw || typeof raw !== 'object') return null;
		const { by, scope } = raw as Record<string, unknown>;
		return typeof by === 'string' && by.startsWith('did:')
			? { by, scope: typeof scope === 'string' ? scope : '' }
			: null;
	} catch {
		return null;
	}
}

function writeAsGroup(kept: AsGroup | null) {
	try {
		if (kept) localStorage.setItem(AS_GROUP, JSON.stringify(kept));
		else localStorage.removeItem(AS_GROUP);
	} catch {
		// It still works this visit.
	}
}

/** What can be allowed later, on top of signing in, and what each asks for. */
type More = Part;
const MORE: Record<More, { key: string; scopes: readonly string[] }> = {
	post: { key: ASKING_POST, scopes: PART_SCOPES.post },
	react: { key: ASKING_REACT, scopes: PART_SCOPES.react },
	follow: { key: ASKING_FOLLOW, scopes: PART_SCOPES.follow },
	declare: { key: ASKING_DECLARE, scopes: PART_SCOPES.declare },
	announce: { key: ASKING_ANNOUNCE, scopes: PART_SCOPES.announce },
	notify: { key: ASKING_NOTIFY, scopes: PART_SCOPES.notify },
	optout: { key: ASKING_OPTOUT, scopes: PART_SCOPES.optout },
	file: { key: ASKING_FILE, scopes: PART_SCOPES.file },
	mutes: { key: ASKING_MUTES, scopes: PART_SCOPES.mutes }
};
type Asked = Record<More, boolean>;
const NOT_ASKED: Asked = {
	post: false,
	react: false,
	follow: false,
	declare: false,
	announce: false,
	notify: false,
	optout: false,
	file: false,
	mutes: false
};

function asking(key: string, set?: boolean): boolean {
	try {
		if (set === true) sessionStorage.setItem(key, '1');
		else if (set === false) sessionStorage.removeItem(key);
		return sessionStorage.getItem(key) === '1';
	} catch {
		return false;
	}
}

function readKept(): Kept | null {
	try {
		const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		if (!raw || typeof raw !== 'object') return null;
		const { did, scope, via } = raw as Record<string, unknown>;
		return typeof did === 'string' && did.startsWith('did:')
			? {
					did,
					scope: typeof scope === 'string' ? scope : '',
					...(via === 'server' ? { via } : {})
				}
			: null;
	} catch {
		return null;
	}
}

function writeKept(kept: Kept | null) {
	try {
		if (kept) localStorage.setItem(KEY, JSON.stringify(kept));
		else localStorage.removeItem(KEY);
	} catch {
		// The session still works this visit; it just won't be picked up next time.
	}
}

/** A path on this site to come back to, or the floor. */
function backTo(state: string | null | undefined): string {
	return state && state.startsWith('/') && !state.startsWith('//') ? state : '/';
}

/** How this copy of the site signs in: as a public web client, as a loopback client, or not at all. */
function mode(): 'web' | 'loopback' | null {
	if (typeof location === 'undefined') return null;
	if (isLoopback(location.hostname)) return 'loopback';
	if (__SITE_ORIGIN__ && location.origin === __SITE_ORIGIN__) return 'web';
	return null;
}

export type Status = 'starting' | 'out' | 'in';

/**
 * Whether this sign-in may post to Bluesky, and edit and delete posts:
 * `yes`, `no` (signing in to post would allow it), or `unknown` until the
 * sign-in's scope has been read, or when it could not be read. Unknown is
 * tried: the server says if it is no.
 */
export type Posting = 'unknown' | 'yes' | 'no';

/**
 * The Bluesky parts the sign-in screen offers, each a box the person can
 * untick: posting, liking and reposting, and following and blocking. Any
 * left out can be allowed later, the first time it is wanted.
 */
export type Choice = 'post' | 'react' | 'follow';
export type Choices = Partial<Record<Choice, boolean>>;
const CHOICES: readonly Choice[] = ['post', 'react', 'follow'];

/** An account found from a handle, before signing in: who it is, and where they will sign in. */
export type Found = {
	did: string;
	/** Their handle, checked both ways; null when it does not check out. */
	handle: string | null;
	/** The host name of the server that will ask for their password (bsky.social, say). */
	host: string;
};

/** Why a handle could not be looked up. */
export class FindError extends Error {
	constructor(readonly reason: 'missing' | 'offline' | 'unsupported' | 'elsewhere') {
		super(reason);
	}
}

/** A handle as typed, made ready to look up: no @, no spaces, lower case. */
export function cleanHandle(raw: string): string {
	const handle = raw.trim().replace(/^@+/, '').replace(/\s+/g, '');
	return handle.startsWith('did:') ? handle : handle.toLowerCase();
}

class Account {
	/** `starting` until the page knows whether this browser is signed in. */
	status = $state<Status>('starting');
	did = $state<string | null>(null);
	/** True while signing in or out. */
	busy = $state(false);
	/** What went wrong last, in words for the person. */
	error = $state<string | null>(null);
	/** True when the site now asks for more than this session was granted: signing in again fixes it. */
	stale = $state(false);
	/** The session, for making requests as the person: the browser client's, or one through the site's server. */
	session = $state.raw<Session | null>(null);
	/** Whether this sign-in may post to Bluesky, and edit and delete posts. */
	posting = $state<Posting>('unknown');
	/** Whether this sign-in may like and repost from the Feed, and read posts as the person (src/lib/feed). */
	reacting = $state<Posting>('unknown');
	/** Whether this sign-in may follow and block, and read who they know in common (src/lib/relations). */
	following = $state<Posting>('unknown');
	/** Whether this sign-in may publish the person's Aturi declaration (src/lib/clients/declaration.svelte.ts). */
	declaring = $state<Posting>('unknown');
	/** Whether this sign-in may post announcements, for an announcer (src/lib/notifications). */
	announcing = $state<Posting>('unknown');
	/** Whether this sign-in may read the person's Bluesky notifications (src/lib/notifications). */
	notifying = $state<Posting>('unknown');
	/** Whether this sign-in may opt the person out of Crossings and back in (src/lib/crossings/optout.svelte.ts). */
	optingOut = $state<Posting>('unknown');
	/** Whether this sign-in may file an issue on the site's repository on Tangled (src/lib/forge/file.ts). */
	filing = $state<Posting>('unknown');
	/** Whether this sign-in may read whom the person mutes on Bluesky, and which lists (src/lib/blocks). */
	readingMutes = $state<Posting>('unknown');
	/** True once a sign-in has just finished here, until the page has said where they stand (src/lib/ui/Arrival.svelte). */
	arrived = $state(false);
	/**
	 * A session for the group's own account, for an admin or moderator acting
	 * for the group (src/lib/atproto/moderation.svelte.ts). Its requests go
	 * to the group's host, which allows each one only as far as the roles of
	 * the person who made it allow. Null for everyone else, and until they
	 * sign in as the group.
	 */
	groupSession = $state.raw<OAuthSession | null>(null);
	/** What the group's host granted that session, as it said. */
	groupScope = $state('');

	/** Whether signing in can work at this address at all. */
	readonly mode = mode();

	#client: Promise<BrowserOAuthClient> | null = null;
	#started = false;
	/** Whether the person's own session is through the site's server. */
	#viaServer = false;
	/** The library's test for an error that means a session is over, once the library is loaded. */
	#isOver: ((e: unknown) => boolean) | null = null;
	/** Tries made to pick up the kept sign-in that failed for a reason that may pass. */
	#tries = 0;
	/** Stops waiting to try again, while the page waits. */
	#stopWaiting: (() => void) | null = null;

	/** The person's handle, once their profile has been read. */
	get handle(): string | null {
		return (this.did && profiles.get(this.did)?.handle) || null;
	}

	/** What to call them: their display name, else their handle, else their DID cut short. */
	get name(): string {
		if (!this.did) return '';
		const profile = profiles.get(this.did);
		return profile?.displayName?.trim() || profile?.handle || `${this.did.slice(0, 16)}…`;
	}

	/** The host name of the server that signs this person in (bsky.social, say), once signed in. */
	get server(): string | null {
		try {
			return this.session ? new URL(this.session.serverMetadata.issuer).host : null;
		} catch {
			return null;
		}
	}

	/** Where sign-in does work, when it doesn't here. */
	get home(): string | null {
		return this.mode ? null : __SITE_ORIGIN__;
	}

	#load(): Promise<BrowserOAuthClient> {
		if (this.#client) return this.#client;
		const client = import('@atproto/oauth-client-browser').then((lib) => {
			this.#isOver = lib.isExpectedSessionError;
			const clientMetadata =
				this.mode === 'loopback'
					? lib.buildAtprotoLoopbackClientMetadata({
							scope: ALL_SCOPE,
							redirect_uris: [`http://127.0.0.1:${location.port}${CALLBACK_PATH}`]
						})
					: webClientMetadata(__SITE_ORIGIN__!);
			return new lib.BrowserOAuthClient({
				clientMetadata,
				handleResolver: HANDLE_RESOLVER,
				responseMode: 'fragment',
				// A session revoked or run out elsewhere: this browser is signed out, of it alone.
				onSessionDeleted: (sub) => {
					if (sub === GROUP.did) this.#forgetGroup();
					// A browser session they had before signing in through the server is not this one.
					else if (sub === this.did && !this.#viaServer) this.#forget();
				}
			});
		});
		this.#client = client;
		// A library that did not arrive (offline, say) is fetched again the next time it is wanted.
		client.catch(() => {
			if (this.#client === client) this.#client = null;
		});
		return client;
	}

	/**
	 * Whether an error picking up a session means it is over: run out or
	 * revoked at the person's server, no longer in this browser, or unusable.
	 * The library has deleted it by then. Anything else (their server not
	 * answering, a request that timed out, the library not loading) may pass.
	 */
	#over(e: unknown): boolean {
		return this.#isOver?.(e) ?? false;
	}

	/** Pick up a session this browser has, or finish signing in. Once per page load. */
	async start() {
		if (this.#started) return;
		this.#started = true;
		const kept = readKept();
		const returning = location.pathname === CALLBACK_PATH;
		// Back from signing in through the site's server, on the page it left.
		const viaServer = asking(ASKING_SERVER);
		asking(ASKING_SERVER, false);
		const asked = { ...NOT_ASKED };
		for (const more of Object.keys(MORE) as More[]) {
			asked[more] = (returning || viaServer) && asking(MORE[more].key);
			asking(MORE[more].key, false);
		}
		const askedGroup = returning && asking(ASKING_GROUP);
		asking(ASKING_GROUP, false);
		// The site's server sends a sign-in that didn't work back with why.
		const failed = readSignInError(new URL(location.href));
		if (failed) {
			const url = new URL(location.href);
			url.searchParams.delete('oauth_error');
			await goto(url.pathname + url.search + url.hash, { replace: true, shallow: true }).catch(
				() => {}
			);
		}
		const hinted = hasSignedInHint();
		if (!this.mode || (!kept && !returning && !viaServer && !hinted)) {
			this.status = 'out';
			if (failed) this.error = failed;
			if (returning) await goto('/', { replaceState: true });
			return;
		}
		if (!returning) {
			if (viaServer || kept?.via === 'server' || (!kept && hinted)) {
				await this.#resumeServer(kept, viaServer && !failed ? asked : null);
			} else {
				await this.#resume(kept!);
			}
			if (failed) this.error = failed;
			return;
		}
		try {
			const client = await this.#load();
			// Back here with nothing to finish (the page opened again, say): as on any other page.
			if (!client.readCallbackParams()) {
				await goto('/', { replaceState: true });
				if (kept) await this.#resume(kept);
				else this.status = 'out';
				return;
			}
			const result = await client.initCallback();
			if (result.session.did === GROUP.did) {
				// Back from signing in as the group: a second session beside the person's
				// own, never in place of it.
				await this.#arriveAsGroup(client, result.session, kept, askedGroup);
			} else {
				this.#use(result.session, SCOPE, asked);
				// Signed in with the browser client over one through the server: that one goes.
				if (kept?.via === 'server') void endServerSession();
				await this.#pickUpGroup(result.session.did, client);
				this.arrived = true;
			}
			await goto(backTo(result.state), { replaceState: true });
		} catch (e) {
			const state = (e as { state?: string } | null)?.state;
			console.warn('Sign-in', e);
			if (kept) {
				// Whoever was signed in here still is. The trip was for something more
				// (posting, say, or acting as the group), and they come back without it:
				// they pressed Deny, or took too long, or their server failed.
				await goto(backTo(state), { replaceState: true });
				await this.#resume(kept);
			} else {
				this.#forget();
				this.error = 'Signing in did not finish. You can try again.';
				await goto(backTo(state), { replaceState: true });
			}
		}
	}

	/**
	 * Pick up the sign-in this browser keeps, by the person's DID, not by
	 * whichever account the library used last (that can be the group). If it
	 * is over, they are signed out here and told so. If it fails for a reason
	 * that may pass, it is kept, and tried again: after a moment, when the
	 * browser comes back online, or when they come back to the tab. After a
	 * few tries the page shows them signed out meanwhile, and says it is still
	 * trying; signing in again from there works as ever.
	 */
	async #resume(kept: Kept) {
		this.#stopWaiting?.();
		this.#stopWaiting = null;
		// Signed out, or in as someone else, in another tab meanwhile: nothing to pick up.
		if (readKept()?.did !== kept.did) {
			if (this.status === 'starting') this.status = 'out';
			return;
		}
		let client: BrowserOAuthClient;
		let session: OAuthSession;
		try {
			client = await this.#load();
			session = await client.restore(kept.did);
		} catch (e) {
			console.warn('Sign-in', e);
			if (this.#over(e)) {
				this.#forget();
				this.error = 'Your sign-in has run out. You can sign in again.';
				return;
			}
			this.#tries += 1;
			if (this.#tries > PATIENCE && this.status === 'starting') {
				this.status = 'out';
				this.error =
					'Your sign-in could not be picked up just now. The site is still trying, or you can sign in again.';
			}
			this.#waitToResume(() => this.#resume(kept));
			return;
		}
		this.#tries = 0;
		this.#use(session, kept.scope);
		await this.#pickUpGroup(session.did, client);
	}

	/**
	 * Pick up a sign-in through the site's server: ask the server who is
	 * signed in. As with the browser client, only a definite no signs them
	 * out here; the server not answering is tried again, the same way. A
	 * browser sign-in this browser kept from before is picked up instead,
	 * when the server has none (a sign-in through it that didn't finish).
	 * `asked` is what was asked for, when just back from signing in.
	 */
	async #resumeServer(kept: Kept | null, asked: Asked | null = null) {
		this.#stopWaiting?.();
		this.#stopWaiting = null;
		const probe = await probeServerSession();
		if (probe.status === 'in') {
			this.#tries = 0;
			const session: Session = serverSession(probe.info, () => {
				if (this.session !== session) return;
				this.#forget();
				this.error = 'Your sign-in has run out. You can sign in again.';
			});
			const same = kept?.via === 'server' && kept.did === probe.info.did;
			this.#use(session, asked || !same ? SCOPE : kept.scope, asked ?? NOT_ASKED, true);
			if (asked) this.arrived = true;
			await this.#pickUpGroup(session.did);
			return;
		}
		if (probe.status === 'out') {
			if (kept && kept.via !== 'server') return this.#resume(kept);
			const had = kept?.via === 'server';
			this.#forget();
			if (had) this.error = 'Your sign-in has run out. You can sign in again.';
			return;
		}
		this.#tries += 1;
		if (this.#tries > PATIENCE && this.status === 'starting') {
			this.status = 'out';
			this.error =
				'Your sign-in could not be picked up just now. The site is still trying, or you can sign in again.';
		}
		this.#waitToResume(() => this.#resumeServer(kept, asked));
	}

	/** Wait to try picking up the sign-in again: for a while, or until the browser is back online or the tab is shown. */
	#waitToResume(again: () => Promise<void>) {
		const delay = AGAIN[Math.min(this.#tries, AGAIN.length) - 1] ?? AGAIN[0];
		const now = () => {
			stop();
			void again();
		};
		const shown = () => {
			if (document.visibilityState === 'visible') now();
		};
		const timer = setTimeout(now, delay);
		window.addEventListener('online', now);
		document.addEventListener('visibilitychange', shown);
		const stop = () => {
			clearTimeout(timer);
			window.removeEventListener('online', now);
			document.removeEventListener('visibilitychange', shown);
			if (this.#stopWaiting === stop) this.#stopWaiting = null;
		};
		this.#stopWaiting = stop;
	}

	#use(session: Session, scope: string, asked: Asked = NOT_ASKED, viaServer = false) {
		this.#stopWaiting?.();
		this.#tries = 0;
		this.#viaServer = viaServer;
		this.session = session;
		this.did = session.did;
		this.status = 'in';
		this.error = null;
		// Asking for more than signing in asks for now is fine: a sign-in from before the
		// Bluesky parts were optional asked for them all, and still has what it needs.
		this.stale = !asksFor(scope, SCOPES);
		this.posting = 'unknown';
		this.reacting = 'unknown';
		this.following = 'unknown';
		this.declaring = 'unknown';
		this.announcing = 'unknown';
		this.notifying = 'unknown';
		this.optingOut = 'unknown';
		this.filing = 'unknown';
		this.readingMutes = 'unknown';
		writeKept({ did: session.did, scope, ...(viaServer ? { via: 'server' as const } : {}) });
		wantProfiles([session.did]);
		// What the server granted, as it said when it signed them in.
		session.getTokenInfo(false).then(
			(info) => {
				if (this.session !== session) return;
				// Just back from allowing it: if the scope reads as no, let the server decide.
				this.posting = grantsPosting(info.scope) ? 'yes' : asked.post ? 'unknown' : 'no';
				this.reacting = grantsReacting(info.scope) ? 'yes' : asked.react ? 'unknown' : 'no';
				this.following = grantsFollowing(info.scope) ? 'yes' : asked.follow ? 'unknown' : 'no';
				this.declaring = grantsDeclaring(info.scope) ? 'yes' : asked.declare ? 'unknown' : 'no';
				this.announcing = grantsAnnouncing(info.scope) ? 'yes' : asked.announce ? 'unknown' : 'no';
				this.notifying = grantsNotifying(info.scope) ? 'yes' : asked.notify ? 'unknown' : 'no';
				this.optingOut = grantsOptingOut(info.scope) ? 'yes' : asked.optout ? 'unknown' : 'no';
				this.filing = grantsFiling(info.scope) ? 'yes' : asked.file ? 'unknown' : 'no';
				this.readingMutes = grantsReadingMutes(info.scope) ? 'yes' : asked.mutes ? 'unknown' : 'no';
			},
			() => {}
		);
	}

	/**
	 * Back from the group's host with a session for the group. It is kept for
	 * the person signed in here, if they asked for it from this tab; anything
	 * else is let go at once. Either way the person's own session is picked
	 * up again by name, so the OAuth library goes back to them too.
	 */
	async #arriveAsGroup(
		client: BrowserOAuthClient,
		session: OAuthSession,
		kept: Kept | null,
		asked: boolean
	) {
		if (kept && asked) this.#useGroup(session, kept.did);
		else await session.signOut().catch((e) => console.warn('Group sign-in', e));
		// Signing in to the site with the group's own handle lands here too.
		const why = asked
			? 'Sign in as yourself first, then act for the group from the back room.'
			: 'That is the group’s own account. Sign in with your own: an admin or moderator acts for the group from the back room.';
		if (!kept) {
			this.#forget();
			this.error = why;
			return;
		}
		if (kept.via === 'server') await this.#resumeServer(kept);
		else this.#use(await client.restore(kept.did), kept.scope);
		if (!asked) this.error = why;
	}

	/**
	 * Pick up the sign-in as the group this browser keeps, if it was made by
	 * the person now signed in. One made by anyone else is let go. `client`
	 * is the browser client their own session came from; with none (a
	 * sign-in through the site's server) it is loaded only if there is a
	 * sign-in as the group to pick up.
	 */
	async #pickUpGroup(did: string, own?: BrowserOAuthClient) {
		const held = readAsGroup();
		if (!held) return;
		let client: BrowserOAuthClient;
		try {
			client = own ?? (await this.#load());
		} catch (e) {
			console.warn('Group session', e);
			return;
		}
		if (held.by === did) {
			try {
				this.#useGroup(await client.restore(GROUP.did), did);
			} catch (e) {
				console.warn('Group session', e);
				// Run out, or revoked at the host: they sign in as the group again when they
				// need to. Anything else (the host not answering, say) is tried again the
				// next time the page opens.
				if (this.#over(e)) writeAsGroup(null);
			}
		} else {
			writeAsGroup(null);
			await client.revoke(GROUP.did).catch((e) => console.warn('Group session', e));
		}
		// Either of those leaves the library pointing at the group: point it back at the
		// person, when their own session is the library's.
		if (own) await own.restore(did).catch((e) => console.warn('Sign-in', e));
	}

	#useGroup(session: OAuthSession, by: string) {
		const held = readAsGroup();
		this.groupSession = session;
		this.groupScope = held?.by === by ? held.scope : '';
		writeAsGroup({ by, scope: this.groupScope });
		session.getTokenInfo(false).then(
			(info) => {
				if (this.groupSession !== session) return;
				this.groupScope = info.scope ?? '';
				writeAsGroup({ by, scope: this.groupScope });
			},
			() => {}
		);
	}

	#forgetGroup() {
		this.groupSession = null;
		this.groupScope = '';
		writeAsGroup(null);
	}

	/**
	 * Go to the group's host to sign in as the group, for an admin or
	 * moderator. The host asks who they are at their own server, checks
	 * their roles, and asks whether to let this site act for the group as
	 * far as those roles allow (MODERATE_SCOPES). They come back to the page
	 * they were on, still signed in as themselves.
	 */
	signInAsGroup() {
		if (!this.did) return;
		asking(ASKING_GROUP, true);
		return this.#go(GROUP.did, { scope: MODERATE_SCOPES.join(' ') });
	}

	/** Stop acting as the group in this browser: the host forgets the session, and so does the site. */
	async signOutOfGroup() {
		const session = this.groupSession;
		this.#forgetGroup();
		await session?.signOut().catch((e) => console.warn('Group sign-out', e));
	}

	#forget() {
		this.#stopWaiting?.();
		this.#tries = 0;
		// Whoever is no longer signed in here no longer acts as the group here either.
		const group = this.groupSession;
		const orphan = !group && readAsGroup() !== null;
		this.#forgetGroup();
		if (group) void group.signOut().catch((e) => console.warn('Group sign-out', e));
		else if (orphan) {
			void this.#client
				?.then((client) => client.revoke(GROUP.did))
				.catch((e) => console.warn('Group sign-out', e));
		}
		this.session = null;
		this.did = null;
		this.status = 'out';
		this.stale = false;
		this.posting = 'unknown';
		this.reacting = 'unknown';
		this.following = 'unknown';
		this.declaring = 'unknown';
		this.announcing = 'unknown';
		this.notifying = 'unknown';
		this.optingOut = 'unknown';
		this.filing = 'unknown';
		this.readingMutes = 'unknown';
		this.arrived = false;
		writeKept(null);
	}

	/**
	 * Find the account behind a handle, and the server that will sign them in,
	 * without signing in yet: the same lookup signing in does, so what is
	 * shown is where they will go. The handle goes to the handle resolver
	 * above; the account's DID document comes from the PLC directory (or the
	 * account's own domain), and the rest from their server.
	 */
	async find(input: string): Promise<Found> {
		const handle = cleanHandle(input);
		if (!this.mode) throw new FindError('elsewhere');
		const client = await this.#load();
		let did: string;
		let checked: string | null;
		try {
			const identity = await client.oauthResolver.resolveIdentity(handle);
			did = identity.did;
			checked = identity.handle && identity.handle !== 'handle.invalid' ? identity.handle : null;
		} catch (e) {
			console.warn('Find', e);
			throw new FindError(navigator.onLine === false ? 'offline' : 'missing');
		}
		try {
			const { metadata } = await client.oauthResolver.resolveFromIdentity(did);
			return { did, handle: checked, host: new URL(metadata.issuer).host };
		} catch (e) {
			console.warn('Find', e);
			throw new FindError(navigator.onLine === false ? 'offline' : 'unsupported');
		}
	}

	/**
	 * Go to the person's server to sign in, with a handle (alice.bsky.social),
	 * a DID, or their server's address. The page leaves and comes back to
	 * /oauth/callback, then to where they were. It always asks for SCOPES,
	 * and for each Bluesky part in `choices` as well: posting (POST_SCOPES),
	 * liking and reposting (REACT_SCOPES), following and blocking
	 * (FOLLOW_SCOPES). For any left out, the site asks the first time it is
	 * wanted.
	 */
	signIn(input: string, choices: Choices = {}) {
		const chosen = CHOICES.filter((one) => choices[one]);
		for (const one of CHOICES) asking(MORE[one].key, chosen.includes(one));
		return this.#go(cleanHandle(input), { parts: chosen });
	}

	/**
	 * Sign in again as the person signed in now, for a sign-in from before
	 * the site wanted something (`stale`). It asks for what signing in asks
	 * for now, and for whatever this sign-in was allowed on top, so signing
	 * in again takes nothing away.
	 */
	signInAgain() {
		const who = this.handle ?? this.did;
		if (!who) return;
		const kept = (Object.keys(MORE) as More[]).filter((one) => this.#has(one));
		for (const one of Object.keys(MORE) as More[]) asking(MORE[one].key, kept.includes(one));
		return this.#go(who, { parts: kept });
	}

	/**
	 * Make a new account at a host (its address, https://bsky.social say) and
	 * come back signed in with it. The host's own page does the making.
	 */
	create(service: string) {
		return this.#go(service, { prompt: 'create' });
	}

	/**
	 * Go to the person's server to let the site post to Bluesky for them (and
	 * edit or delete their posts), as well as everything signing in already
	 * allows, and come back to where they were. Their server shows them what
	 * is being asked.
	 */
	allowPosting() {
		return this.#allow('post');
	}

	/**
	 * The same, to let the site like and repost for them from the Feed, and
	 * read posts as they see them, so it knows what they have liked.
	 */
	allowReacting() {
		return this.#allow('react');
	}

	/** The same, to follow and block for them, and see who they know in common with an account. */
	allowFollowing() {
		return this.#allow('follow');
	}

	/**
	 * The same, to let the site publish the person's Aturi declaration: the
	 * one public record saying which app they open Bluesky links in. They
	 * come back to the page they were on.
	 */
	allowDeclaring() {
		return this.#allow('declare');
	}

	/** The same, for an announcer, to post an announcement and take one down. */
	allowAnnouncing() {
		return this.#allow('announce');
	}

	/** The same, to read the person's Bluesky notifications for the notifications panel. */
	allowNotifying() {
		return this.#allow('notify');
	}

	#allow(more: More) {
		const who = this.handle ?? this.did;
		if (!who) return;
		asking(MORE[more].key, true);
		return this.#go(who, { parts: this.#withMore(more) });
	}

	/** Whether this sign-in has been granted one of the things allowed later. */
	#has(more: More): boolean {
		const state = {
			post: this.posting,
			react: this.reacting,
			follow: this.following,
			declare: this.declaring,
			announce: this.announcing,
			notify: this.notifying,
			optout: this.optingOut,
			file: this.filing,
			mutes: this.readingMutes
		}[more];
		return state === 'yes';
	}

	/**
	 * The same, to let the site opt the person out of Crossings and back in:
	 * make or delete the one record that says so. They come back to the page
	 * they were on.
	 */
	allowOptingOut() {
		return this.#allow('optout');
	}

	/**
	 * The same, to let the site file an issue on its repository on Tangled
	 * for them (src/lib/forge/file.ts). They come back to the form, with what
	 * they wrote still in it.
	 */
	allowFiling() {
		return this.#allow('file');
	}

	/**
	 * The same, to let the site see whom the person mutes on Bluesky, so it
	 * can hide those people from them in the rooms (src/lib/blocks).
	 */
	allowReadingMutes() {
		return this.#allow('mutes');
	}

	/**
	 * What to ask for when allowing one more thing, on top of everything
	 * signing in asks for: what this sign-in already has, and the new thing.
	 * Asking again without what it has would take that away.
	 */
	#withMore(more: More): More[] {
		return (Object.keys(MORE) as More[]).filter((one) => one === more || this.#has(one));
	}

	/** Everything signing in asks for, and these on top. */
	#scopeOf(extra: readonly More[]): string {
		return [...SCOPES, ...extra.flatMap((one) => MORE[one].scopes)].join(' ');
	}

	/** The server refused a post, edit or delete: this sign-in may not after all. */
	cannotPost() {
		this.posting = 'no';
	}

	/** The server refused a like or repost, or to pass on a read of posts: this sign-in may not after all. */
	cannotReact() {
		this.reacting = 'no';
	}

	/** The server refused a follow or block: this sign-in may not after all. */
	cannotFollow() {
		this.following = 'no';
	}

	/** The server refused to write the declaration: this sign-in may not after all. */
	cannotDeclare() {
		this.declaring = 'no';
	}

	/** The server refused to write or delete an announcement: this sign-in may not after all. */
	cannotAnnounce() {
		this.announcing = 'no';
	}

	/** The server refused to pass on a read of Bluesky notifications: this sign-in may not after all. */
	cannotNotify() {
		this.notifying = 'no';
	}

	/** The server refused to make or delete the opt-out: this sign-in may not after all. */
	cannotOptOut() {
		this.optingOut = 'no';
	}

	/** The server refused a token for filing an issue on Tangled: this sign-in may not after all. */
	cannotFile() {
		this.filing = 'no';
	}

	/** The server refused to pass on a read of profiles: this sign-in may not see whom they mute after all. */
	cannotReadMutes() {
		this.readingMutes = 'no';
	}

	/**
	 * Go to sign in: with `parts` on top of what signing in always asks for,
	 * or with `scope` as it stands (signing in as the group).
	 */
	async #go(
		input: string,
		options: { prompt?: 'create'; parts?: readonly More[]; scope?: string }
	) {
		if (!input || this.busy) return;
		if (!this.mode) {
			this.error = 'Signing in works on the site’s own address.';
			return;
		}
		// Through the site's server, when this build signs in that way. Signing in
		// as the group stays with the browser client: the group's host signs it in.
		if (__AUTH_MODE__ === 'bff' && this.mode === 'web' && !options.scope) {
			this.busy = true;
			this.error = null;
			asking(ASKING_SERVER, true);
			// Back with the browser's back button, from a page the browser kept as it was.
			const shown = (event: PageTransitionEvent) => {
				if (!event.persisted) return;
				window.removeEventListener('pageshow', shown);
				for (const one of Object.values(MORE)) asking(one.key, false);
				asking(ASKING_SERVER, false);
				this.busy = false;
			};
			window.addEventListener('pageshow', shown);
			goSignIn(
				input,
				options.prompt ? [] : (options.parts ?? []),
				location.pathname + location.search,
				options.prompt === 'create'
			);
			return;
		}
		// A loopback sign-in comes back to 127.0.0.1, and the session must be kept there too.
		if (this.mode === 'loopback' && location.hostname !== '127.0.0.1') {
			location.replace(location.href.replace(location.hostname, '127.0.0.1'));
			return;
		}
		this.busy = true;
		this.error = null;
		try {
			const client = await this.#load();
			await client.signIn(input, {
				...(options.prompt ? { prompt: options.prompt } : {}),
				scope: options.scope ?? this.#scopeOf(options.parts ?? []),
				state: location.pathname + location.search
			});
		} catch (e) {
			for (const one of Object.values(MORE)) asking(one.key, false);
			asking(ASKING_GROUP, false);
			// Back from the sign-in page with the browser's back button: nothing went wrong.
			if (e instanceof Error && e.message === 'User navigated back') return;
			console.warn('Sign-in', e);
			this.error = options.prompt
				? 'That host could not be reached just now. Try again, or pick another.'
				: 'Signing in did not start. Try again in a moment.';
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Sign out: the person's server forgets the session, and so does this
	 * browser. A sign-in as the group goes first, so it never outlasts them.
	 */
	async signOut() {
		const session = this.session;
		this.busy = true;
		try {
			await this.signOutOfGroup();
			await session?.signOut();
		} catch (e) {
			// Forget it here anyway: the token cannot be used without this browser's key.
			console.warn('Sign-out', e);
		} finally {
			this.#forget();
			this.busy = false;
		}
	}
}

export const account = new Account();
