/**
 * Signing in, with atproto OAuth: the person's own server (their PDS) asks
 * them whether to let this site act for them, and with what permissions
 * (src/lib/atproto/config.ts lists them). The site is a browser-only OAuth
 * client: the session lives in this browser's IndexedDB, bound to a key that
 * cannot be read out of it, and nothing passes through a server of ours. The
 * OAuth library is loaded only when it is needed.
 *
 * An admin or moderator can also sign in as the group, at the group's host,
 * to act for it (`signInAsGroup`). That is a second session, kept beside
 * their own and never in place of it, and only for the person who made it.
 * The library keeps one "current" account per browser, the last one used, so
 * the person's own session is always picked up by their DID.
 *
 * A sign-in is let go only when it is over: run out or revoked at their
 * server, or no longer in this browser. A server that doesn't answer, a
 * library that doesn't load or a trip that comes back with nothing leaves
 * them signed in, and the page tries again: every new sign-in means their
 * server's permission screen again. Letting go clears what this browser keeps
 * of the rooms too (./saved.ts).
 *
 * Someone this browser keeps signed in is taken as signed in as soon as the
 * page opens, before the session has been picked up (./kept-sign-in.ts), so
 * what was kept of the rooms shows without waiting for it. Whatever is asked
 * of their server waits until it has. If it turns out to have run out, they
 * show as signed out a moment after the page opened, and what was kept goes.
 */

import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser';
import { goto } from '$app/navigation';
import { profiles, unread, wantProfiles } from '#lib/directory/profiles.svelte.ts';
import { countWrites } from '#lib/update/stake.ts';
import { CALLBACK_PATH, isLoopback, webClientMetadata } from './client-metadata.ts';
import { KeptSignIn } from './kept-sign-in.ts';
import {
	ALL_SCOPE,
	ANNOUNCE_SCOPES,
	COLIBRI,
	COLIBRI_SCOPES,
	DECLARE_SCOPES,
	FILE_SCOPES,
	FOLLOW_SCOPES,
	GROUP,
	MODERATE_SCOPES,
	LABEL_PREFS_SCOPES,
	MUTE_SCOPES,
	PUSH_SCOPES,
	OPTOUT_SCOPES,
	PHOTO_SCOPES,
	POST_SCOPES,
	PUBLIC_APPVIEW,
	REACT_SCOPES,
	SCOPE,
	SCOPES,
	SCORE_SCOPES,
	SIGN_IN_SCOPES
} from './config.ts';
import {
	coversSignIn,
	grantsAnnouncing,
	grantsColibri,
	grantsDeclaring,
	grantsFiling,
	grantsFollowing,
	grantsOptingOut,
	grantsPhotos,
	grantsPosting,
	grantsPushing,
	grantsReacting,
	grantsReadingLabelPrefs,
	grantsReadingMutes,
	grantsReadingScores
} from './scope.ts';
import { known } from './known.svelte.ts';
import { forgetSaved, keepFor, tidySaved } from './saved.ts';
import { endSession } from './sign-out.ts';
import { reached } from './timing.ts';

/** This browser's signed-in account, and the permissions asked for when it signed in. */
const KEY = 'simcluster:account';

/**
 * Who turns a handle into an account before signing in, since a browser
 * cannot ask DNS itself. It learns the handle being signed in with.
 */
const HANDLE_RESOLVER = PUBLIC_APPVIEW;

type Kept = { did: string; scope: string };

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

const RUN_OUT = 'Your sign-in has run out. You can sign in again.';

/**
 * Set while this tab is away at the person's server having asked for
 * that part, so that the page knows what it asked for when it comes back. In
 * this tab only.
 */
const ASKING_POST = 'simcluster:asking-post';
const ASKING_REACT = 'simcluster:asking-react';
const ASKING_FOLLOW = 'simcluster:asking-follow';
const ASKING_DECLARE = 'simcluster:asking-declare';
const ASKING_ANNOUNCE = 'simcluster:asking-announce';
const ASKING_OPTOUT = 'simcluster:asking-optout';
const ASKING_PUSH = 'simcluster:asking-push';
const ASKING_MUTES = 'simcluster:asking-mutes';
const ASKING_LABELS = 'simcluster:asking-labels';
const ASKING_SCORES = 'simcluster:asking-scores';
const ASKING_FILE = 'simcluster:asking-file';
const ASKING_PHOTOS = 'simcluster:asking-photos';
const ASKING_COLIBRI = 'simcluster:asking-colibri';

const ASKING_GROUP = 'simcluster:asking-group';

/**
 * A sign-in as the group that this browser keeps, and the DID of the person
 * who made it. It is picked up again only for them, and let go when they sign
 * out, so someone else on the same browser never finds themselves able to act
 * as the group.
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
type More =
	| 'post'
	| 'react'
	| 'follow'
	| 'declare'
	| 'announce'
	| 'optout'
	| 'push'
	| 'file'
	| 'mutes'
	| 'labels'
	| 'scores'
	| 'photos'
	| 'colibri';
const MORE: Record<More, { key: string; scopes: string[] }> = {
	post: { key: ASKING_POST, scopes: POST_SCOPES },
	react: { key: ASKING_REACT, scopes: REACT_SCOPES },
	follow: { key: ASKING_FOLLOW, scopes: FOLLOW_SCOPES },
	declare: { key: ASKING_DECLARE, scopes: DECLARE_SCOPES },
	announce: { key: ASKING_ANNOUNCE, scopes: ANNOUNCE_SCOPES },
	optout: { key: ASKING_OPTOUT, scopes: OPTOUT_SCOPES },
	push: { key: ASKING_PUSH, scopes: PUSH_SCOPES },
	file: { key: ASKING_FILE, scopes: FILE_SCOPES },
	mutes: { key: ASKING_MUTES, scopes: MUTE_SCOPES },
	labels: { key: ASKING_LABELS, scopes: LABEL_PREFS_SCOPES },
	scores: { key: ASKING_SCORES, scopes: SCORE_SCOPES },
	photos: { key: ASKING_PHOTOS, scopes: PHOTO_SCOPES },
	colibri: { key: ASKING_COLIBRI, scopes: COLIBRI_SCOPES }
};
type Asked = Record<More, boolean>;
const NOT_ASKED: Asked = {
	post: false,
	react: false,
	follow: false,
	declare: false,
	announce: false,
	optout: false,
	push: false,
	file: false,
	mutes: false,
	labels: false,
	scores: false,
	photos: false,
	colibri: false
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
		const { did, scope } = raw as Record<string, unknown>;
		return typeof did === 'string' && did.startsWith('did:')
			? { did, scope: typeof scope === 'string' ? scope : '' }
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
 * Whether this sign-in may do one of the optional things: `unknown` until its
 * scope has been read, or when it could not be read. Unknown is tried: the
 * server says if it is no.
 */
export type Posting = 'unknown' | 'yes' | 'no';

/** Just back from allowing something (`asked`), a scope that reads as no is left for the server to say. */
const allowed = (granted: boolean, asked: boolean): Posting =>
	granted ? 'yes' : asked ? 'unknown' : 'no';

/** The Bluesky parts the sign-in screen offers on top, each a box the person can untick. */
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
	/**
	 * `starting` until the page knows whether this browser is signed in. It
	 * keeps a sign-in or it does not, so that is known as the page opens,
	 * but for one coming back from their server.
	 */
	status = $state<Status>('starting');
	did = $state<string | null>(null);
	/** Whose sign-in this browser keeps, picked up yet or not: undefined until the page has looked. */
	whose = $state<string | null | undefined>(undefined);
	/** Who last signed out on this page. A sign-in that runs out leaves it as it was. */
	left = $state<string | null>(null);
	/** True while signing in or out. */
	busy = $state(false);
	/** What went wrong last, in words for the person. */
	error = $state<string | null>(null);
	/** True when the site now asks for more than this session was granted: signing in again fixes it. */
	stale = $state(false);
	session = $state.raw<OAuthSession | null>(null);
	/** What this sign-in may do on top of signing in, each as in Posting. */
	posting = $state<Posting>('unknown');
	reacting = $state<Posting>('unknown');
	following = $state<Posting>('unknown');
	declaring = $state<Posting>('unknown');
	announcing = $state<Posting>('unknown');
	optingOut = $state<Posting>('unknown');
	pushing = $state<Posting>('unknown');
	filing = $state<Posting>('unknown');
	readingMutes = $state<Posting>('unknown');
	readingLabelPrefs = $state<Posting>('unknown');
	readingScores = $state<Posting>('unknown');
	photos = $state<Posting>('unknown');
	/** The channel of Colibri's in the Chat room, on a build that shows one. */
	colibri = $state<Posting>('unknown');
	/** True once a sign-in has just finished here, until the page has said where they stand (src/lib/ui/Arrival.svelte). */
	arrived = $state(false);
	/**
	 * A session for the group's own account, for an admin or moderator acting
	 * for the group (./moderation.svelte.ts). The group's host allows each
	 * request only as far as the roles of the person who made it go.
	 */
	groupSession = $state.raw<OAuthSession | null>(null);
	/** What the group's host granted that session, as it said. */
	groupScope = $state('');

	/** Whether signing in can work at this address at all. */
	readonly mode = mode();

	#client: Promise<BrowserOAuthClient> | null = null;
	#started = false;
	/** The library's test for an error that means a session is over, once the library is loaded. */
	#isOver: ((e: unknown) => boolean) | null = null;
	/** Tries made to pick up the kept sign-in that failed for a reason that may pass. */
	#tries = 0;
	#stopWaiting: (() => void) | null = null;
	/** The kept sign-in the page goes by until its session is picked up (./kept-sign-in.ts). */
	#standIn: KeptSignIn | null = null;
	/** Goes up when that session comes, for what can be read of it only then. */
	#arrivals = $state(0);

	get handle(): string | null {
		return (this.did && profiles.get(this.did)?.handle) || null;
	}

	/** What to call them: their display name, else their handle, by what they had on the last visit until it is read, else their DID cut short. */
	get name(): string {
		if (!this.did) return '';
		const profile = profiles.get(this.did);
		return (
			profile?.displayName?.trim() ||
			profile?.handle ||
			known.face(this.did)?.name ||
			known.handle(this.did) ||
			`${this.did.slice(0, 16)}…`
		);
	}

	/** Whether what to call them is still on its way: until it is here, the header shows bones and not their DID. */
	get unnamed(): boolean {
		return !!this.did && unread(this.did) && !known.face(this.did)?.name && !known.handle(this.did);
	}

	/** The host name of the server that signs this person in (bsky.social, say), once signed in. */
	get server(): string | null {
		// Not known of a kept sign-in until its session has been picked up.
		void this.#arrivals;
		const issuer = this.session?.serverMetadata?.issuer;
		try {
			return issuer ? new URL(issuer).host : null;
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
				onSessionDeleted: (sub, cause) => {
					if (sub === GROUP.did) this.#forgetGroup();
					// One still being picked up is `#resume`'s to let go of, which says why.
					else if (sub === this.did && !this.#standIn) {
						this.#forget();
						// Their server refused it. Signed out here or in another tab, there is nothing to say.
						if (cause instanceof lib.TokenRefreshError || cause instanceof lib.TokenInvalidError)
							this.error = RUN_OUT;
					}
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
	 * Whether an error picking up a session means it is over: run out, revoked,
	 * no longer in this browser, or unusable. The library has deleted it by
	 * then. Anything else may pass.
	 */
	#over(e: unknown): boolean {
		return this.#isOver?.(e) ?? false;
	}

	/** Pick up a session this browser has, or finish signing in. Once per page load. */
	async start() {
		if (this.#started) return;
		this.#started = true;
		const kept = readKept();
		this.whose = kept?.did ?? null;
		// What this browser kept of the rooms for someone else, or could not clear in time, goes.
		tidySaved(kept?.did ?? null);
		const returning = location.pathname === CALLBACK_PATH;
		const asked = { ...NOT_ASKED };
		for (const more of Object.keys(MORE) as More[]) {
			asked[more] = returning && asking(MORE[more].key);
			asking(MORE[more].key, false);
		}
		const askedGroup = returning && asking(ASKING_GROUP);
		asking(ASKING_GROUP, false);
		if (!this.mode || (!kept && !returning)) {
			this.status = 'out';
			if (returning) await goto('/', { replaceState: true });
			return;
		}
		if (!returning) {
			// Signed out in another tab while this one is still picking them up.
			window.addEventListener('storage', ({ key }) => {
				if (key === KEY && this.whose && (!this.did || this.#standIn)) this.#gone(this.whose);
			});
			this.#goBy(kept!);
			return this.#resume(kept!);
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
				await this.#pickUpGroup(client, result.session.did);
				// Someone signed in already who went for their scores has been told where they
				// stand, and is back on the page that shows them.
				this.arrived = !(asked.scores && kept?.did === result.session.did);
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
	 * Take them as signed in at once, on the sign-in this browser keeps
	 * (./kept-sign-in.ts). What it kept of the rooms can show from here, and
	 * what is asked of their server waits for `#resume` to pick the session up.
	 */
	#goBy(kept: Kept) {
		const standIn = new KeptSignIn(kept.did);
		this.#standIn = standIn;
		this.#use(standIn.asSession(), kept.scope);
		reached('Sign-in: taken as this browser kept it');
	}

	/**
	 * Stop going by the kept sign-in, which could not be picked up: they show
	 * as signed out, and what waited for the session fails. The sign-in stays
	 * kept, and so does what the browser kept of the rooms.
	 */
	#standDown() {
		const standIn = this.#standIn;
		if (!standIn) return;
		this.#standIn = null;
		standIn.fail(new Error('The sign-in could not be picked up'));
		this.session = null;
		this.did = null;
		this.status = 'out';
		this.stale = false;
		this.#clearAllowed();
	}

	/**
	 * Pick up the sign-in this browser keeps, by the person's DID, since the
	 * account the library used last can be the group. If it fails for a reason
	 * that may pass, it is kept and tried again; after a few tries the page
	 * shows them signed out meanwhile, and signing in again from there works as
	 * ever.
	 */
	async #resume(kept: Kept) {
		this.#stopWaiting?.();
		this.#stopWaiting = null;
		if (this.#gone(kept.did)) return;
		let client: BrowserOAuthClient;
		let session: OAuthSession;
		try {
			client = await this.#load();
			session = await client.restore(kept.did);
		} catch (e) {
			console.warn('Sign-in', e);
			if (this.#gone(kept.did)) return;
			if (this.#over(e)) {
				this.#forget();
				this.error = RUN_OUT;
				return;
			}
			this.#tries += 1;
			if (this.#tries > PATIENCE && (this.status === 'starting' || this.#standIn)) {
				this.#standDown();
				this.status = 'out';
				this.error =
					'Your sign-in could not be picked up just now. The site is still trying, or you can sign in again.';
			}
			this.#waitToResume(kept);
			return;
		}
		// Renewing it can put it back in the browser after another tab has taken it out.
		if (this.#gone(kept.did)) return this.#end(client, session.did, session);
		this.#tries = 0;
		reached('Sign-in: picked up');
		const standIn = this.#standIn;
		if (standIn) {
			// The page has gone by it since it opened: what waited for the session goes ahead.
			this.#standIn = null;
			standIn.arrive(session);
			this.#arrivals++;
		} else {
			this.#use(session, kept.scope);
		}
		await this.#pickUpGroup(client, session.did);
	}

	/** Whether whoever this page is still picking up has signed out in another tab meanwhile, or someone else in. */
	#gone(did: string): boolean {
		const now = readKept()?.did ?? null;
		if (now === did) return false;
		this.whose = now;
		this.#standDown();
		if (this.status === 'starting') this.status = 'out';
		return true;
	}

	#waitToResume(kept: Kept) {
		const delay = AGAIN[Math.min(this.#tries, AGAIN.length) - 1] ?? AGAIN[0];
		const now = () => {
			stop();
			void this.#resume(kept);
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

	#clearAllowed() {
		this.posting = 'unknown';
		this.reacting = 'unknown';
		this.following = 'unknown';
		this.declaring = 'unknown';
		this.announcing = 'unknown';
		this.optingOut = 'unknown';
		this.pushing = 'unknown';
		this.filing = 'unknown';
		this.readingMutes = 'unknown';
		this.readingLabelPrefs = 'unknown';
		this.readingScores = 'unknown';
		this.photos = 'unknown';
		this.colibri = 'unknown';
	}

	#use(session: OAuthSession, scope: string, asked: Asked = NOT_ASKED) {
		this.#stopWaiting?.();
		this.#tries = 0;
		countWrites(session);
		this.session = session;
		this.did = session.did;
		this.whose = session.did;
		this.status = 'in';
		this.error = null;
		// Asking for more than signing in asks for now is fine: a sign-in from before the
		// Bluesky parts were optional asked for them all, and still has what it needs. So
		// does one that asked for the group's spaces by name.
		this.stale = !coversSignIn(scope);
		this.#clearAllowed();
		writeKept({ did: session.did, scope });
		keepFor(session.did);
		wantProfiles([session.did]);
		// What the server granted, as it said when it signed them in.
		session.getTokenInfo(false).then(
			(info) => {
				if (this.session !== session) return;
				this.posting = allowed(grantsPosting(info.scope), asked.post);
				this.reacting = allowed(grantsReacting(info.scope), asked.react);
				this.following = allowed(grantsFollowing(info.scope), asked.follow);
				this.declaring = allowed(grantsDeclaring(info.scope), asked.declare);
				this.announcing = allowed(grantsAnnouncing(info.scope), asked.announce);
				this.optingOut = allowed(grantsOptingOut(info.scope), asked.optout);
				this.pushing = allowed(grantsPushing(info.scope), asked.push);
				this.filing = allowed(grantsFiling(info.scope), asked.file);
				this.readingMutes = allowed(grantsReadingMutes(info.scope), asked.mutes);
				this.readingLabelPrefs = allowed(grantsReadingLabelPrefs(info.scope), asked.labels);
				this.readingScores = allowed(grantsReadingScores(info.scope), asked.scores);
				this.photos = allowed(grantsPhotos(info.scope), asked.photos);
				this.colibri = allowed(grantsColibri(info.scope, COLIBRI), asked.colibri);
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
		else await this.#end(client, session.did, session);
		// Signing in to the site with the group's own handle lands here too.
		const why = asked
			? 'Sign in as yourself first, then act for the group from the back room.'
			: 'That is the group’s own account. Sign in with your own: an admin or moderator acts for the group from the back room.';
		if (!kept) {
			this.#forget();
			this.error = why;
			return;
		}
		this.#use(await client.restore(kept.did), kept.scope);
		if (!asked) this.error = why;
	}

	/** Pick up the sign-in as the group this browser keeps, if the person now signed in made it. */
	async #pickUpGroup(client: BrowserOAuthClient, did: string) {
		const held = readAsGroup();
		if (!held) return;
		if (held.by === did) {
			try {
				const session = await client.restore(GROUP.did);
				// Signed out while the group's host was being asked.
				if (this.did !== did) return;
				this.#useGroup(session, did);
			} catch (e) {
				if (this.did !== did) return;
				console.warn('Group session', e);
				// Run out or revoked: they sign in as the group again when they need
				// to. Anything else is tried again the next time the page opens.
				if (this.#over(e)) writeAsGroup(null);
			}
		} else {
			writeAsGroup(null);
			await this.#end(client, GROUP.did, null);
		}
		// Either of those leaves the library pointing at the group: point it back at the person.
		await client.restore(did).catch((e) => console.warn('Sign-in', e));
	}

	#useGroup(session: OAuthSession, by: string) {
		const held = readAsGroup();
		countWrites(session);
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
	 * Go to the group's host to sign in as the group. The host asks who they
	 * are at their own server and checks their roles (MODERATE_SCOPES). They
	 * come back to the page they were on, still signed in as themselves.
	 */
	signInAsGroup() {
		if (!this.did) return;
		asking(ASKING_GROUP, true);
		return this.#go(GROUP.did, { scope: MODERATE_SCOPES.join(' ') });
	}

	/** Stop acting as the group in this browser, and have the host forget the session. */
	async signOutOfGroup() {
		const session = this.groupSession;
		this.#forgetGroup();
		const client = await this.#client;
		if (!client) return;
		await this.#end(client, GROUP.did, session);
		// One being renewed just now is put back when it comes: the library waits for it, then takes it out.
		void client.revoke(GROUP.did).catch((e) => console.warn('Group sign-out', e));
	}

	/** Take a session out of this browser, and tell its server (./sign-out.ts). */
	#end(client: BrowserOAuthClient, did: OAuthSession['did'], session: OAuthSession | null) {
		return endSession(client, did, session, () => this.#load()).catch((e) =>
			console.warn('Sign-out', e)
		);
	}

	/**
	 * Forget who is signed in here. A sign-in as the group goes too, so it
	 * never outlasts theirs. Their own session is out of this browser already
	 * when it has run out or another tab has ended it: `ending` is it when it
	 * isn't. The page forgets at once, and what comes back is done when the
	 * browser has.
	 */
	async #forget(ending: OAuthSession | null = null) {
		this.#stopWaiting?.();
		this.#tries = 0;
		// Whatever waited for a session still being picked up has nothing to wait for.
		this.#standIn?.fail(new Error('Signed out'));
		this.#standIn = null;
		const loaded = this.#client;
		const group = this.groupSession;
		// The library's client goes with whoever was signed in: an answer still on its way to it
		// (a renewed token, say) would put their session back.
		const leaving = this.session !== null;
		if (leaving) this.#client = null;
		this.#forgetGroup();
		this.session = null;
		this.did = null;
		this.whose = null;
		this.status = 'out';
		this.stale = false;
		this.#clearAllowed();
		this.arrived = false;
		writeKept(null);
		// What was kept of the rooms was theirs to read only while they were signed in.
		forgetSaved();
		const client = await loaded?.catch(() => null);
		if (!client) return;
		await Promise.all([
			ending && this.#end(client, ending.did, ending),
			this.#end(client, GROUP.did, group)
		]);
		if (leaving) await client.dispose();
	}

	/**
	 * Find the account behind a handle, and the server that will sign them in,
	 * without signing in yet: the same lookup signing in does, so what is
	 * shown is where they will go.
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
	 * a DID, or their server's address, asking for what is in
	 * `choices` as well as SCOPES. The page comes back to /oauth/callback, then
	 * to where they were.
	 */
	signIn(input: string, choices: Choices = {}) {
		const chosen = CHOICES.filter((one) => choices[one]);
		for (const one of CHOICES) asking(MORE[one].key, chosen.includes(one));
		return this.#go(cleanHandle(input), { scope: this.#scopeOf(chosen) });
	}

	/**
	 * Sign in again, for a sign-in from before the site wanted something
	 * (`stale`), with whatever it was allowed on top, so nothing is taken away.
	 */
	signInAgain() {
		const who = this.handle ?? this.did;
		if (!who) return;
		// Every sign-in asks for their scores, and a trip marked as for those isn't greeted (start).
		const kept = (Object.keys(MORE) as More[]).filter((one) => one !== 'scores' && this.#has(one));
		for (const one of Object.keys(MORE) as More[]) asking(MORE[one].key, kept.includes(one));
		return this.#go(who, { scope: this.#scopeOf(kept) });
	}

	/**
	 * Make a new account at a host (its address, https://bsky.social say) and
	 * come back signed in with it. The host's own page does the making.
	 */
	create(service: string) {
		return this.#go(service, { prompt: 'create' });
	}

	/**
	 * Each of these goes to the person's server to ask for one part more, with
	 * everything this sign-in already has, and comes back to where they were.
	 */
	allowPosting() {
		return this.#allow('post');
	}

	allowReacting() {
		return this.#allow('react');
	}

	allowFollowing() {
		return this.#allow('follow');
	}

	allowDeclaring() {
		return this.#allow('declare');
	}

	allowAnnouncing() {
		return this.#allow('announce');
	}

	#allow(more: More) {
		const who = this.handle ?? this.did;
		if (!who) return;
		asking(MORE[more].key, true);
		return this.#go(who, { scope: this.#scopeWith(more) });
	}

	#has(more: More): boolean {
		const state = {
			post: this.posting,
			react: this.reacting,
			follow: this.following,
			declare: this.declaring,
			announce: this.announcing,
			optout: this.optingOut,
			push: this.pushing,
			file: this.filing,
			mutes: this.readingMutes,
			labels: this.readingLabelPrefs,
			scores: this.readingScores,
			photos: this.photos,
			colibri: this.colibri
		}[more];
		return state === 'yes';
	}

	allowOptingOut() {
		return this.#allow('optout');
	}

	allowPushing() {
		return this.#allow('push');
	}

	allowFiling() {
		return this.#allow('file');
	}

	allowReadingMutes() {
		return this.#allow('mutes');
	}

	allowReadingLabelPrefs() {
		return this.#allow('labels');
	}

	allowReadingScores() {
		return this.#allow('scores');
	}

	allowPhotos() {
		return this.#allow('photos');
	}

	allowColibri() {
		return this.#allow('colibri');
	}

	/**
	 * What to ask for when allowing one more thing. It includes what this
	 * sign-in already has, since asking again without that would take it away.
	 */
	#scopeWith(more: More): string {
		return this.#scopeOf(
			(Object.keys(MORE) as More[]).filter((one) => one === more || this.#has(one))
		);
	}

	/** Everything signing in asks for, and these on top, each once (posting and photos both upload pictures). */
	#scopeOf(extra: readonly More[]): string {
		return [...new Set([...SIGN_IN_SCOPES, ...extra.flatMap((one) => MORE[one].scopes)])].join(' ');
	}

	/** The server refused that part: this sign-in may not after all. */
	cannotPost() {
		this.posting = 'no';
	}

	cannotReact() {
		this.reacting = 'no';
	}

	cannotFollow() {
		this.following = 'no';
	}

	cannotDeclare() {
		this.declaring = 'no';
	}

	cannotAnnounce() {
		this.announcing = 'no';
	}

	cannotOptOut() {
		this.optingOut = 'no';
	}

	cannotPush() {
		this.pushing = 'no';
	}

	cannotFile() {
		this.filing = 'no';
	}

	cannotReadMutes() {
		this.readingMutes = 'no';
	}

	cannotReadLabelPrefs() {
		this.readingLabelPrefs = 'no';
	}

	cannotReadScores() {
		this.readingScores = 'no';
	}

	async #go(input: string, options: { prompt?: 'create'; scope?: string }) {
		if (!input || this.busy) return;
		if (!this.mode) {
			this.error = 'Signing in works on the site’s own address.';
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
				scope: options.scope ?? SCOPE,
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
	 * Sign out: the session goes from this browser at once, in every tab, and
	 * a sign-in as the group with it. Their servers are told after, and
	 * however slow one is, or if it fails, nothing is left here to sign in
	 * with.
	 */
	async signOut() {
		this.busy = true;
		this.left = this.did;
		await this.#forget(this.session);
		this.busy = false;
	}
}

export const account = new Account();
