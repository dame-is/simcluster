import { account } from '#lib/atproto/account.svelte.ts';
import { missingScope, notAllowed, refusalOf, XrpcError } from '#lib/atproto/xrpc.ts';
import { fileIssue, problemWith, type Draft } from './file.ts';
import { forge } from './forge.svelte.ts';
import type { Issue } from './tangled.ts';
import type { Kind } from './where.ts';

/**
 * The form for a new issue in the Tangled room (./file.ts files it).
 *
 * Whether it is a problem or an idea comes from the page's address, so the
 * heading and the guidance always agree with it.
 *
 * What is typed is kept in this tab as it is typed, so going to look at a
 * file and coming back, or going to the person's server to allow filing
 * the first time, doesn't lose it. Pressing File without the permission
 * sends them to their server; when they come back to this tab the issue is
 * filed (`PENDING`), unless their server said no.
 */

const DRAFT = 'simcluster:forge-draft';
const PENDING = 'simcluster:forge-filing';
const PENDING_MS = 15 * 60_000;

type Kept = Draft & { kind: Kind };

function readDraft(): Kept | null {
	try {
		const raw: unknown = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null');
		if (!raw || typeof raw !== 'object') return null;
		const { title, body, kind } = raw as Record<string, unknown>;
		return typeof title === 'string' && typeof body === 'string'
			? { title, body, kind: kind === 'idea' ? 'idea' : 'problem' }
			: null;
	} catch {
		return null;
	}
}

function keep(key: string, value: unknown) {
	try {
		if (value === null) sessionStorage.removeItem(key);
		else sessionStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Private browsing, say: the draft lasts as long as the page.
	}
}

function takePending(): boolean {
	try {
		const at = Number(sessionStorage.getItem(PENDING));
		sessionStorage.removeItem(PENDING);
		return Number.isFinite(at) && at > 0 && Date.now() - at < PENDING_MS;
	} catch {
		return false;
	}
}

export type Status = 'writing' | 'filing' | 'filed';

class Filing {
	title = $state('');
	body = $state('');
	kind = $state<Kind>('problem');
	status = $state<Status>('writing');
	/** Why the last press didn't file it, in words for the person. */
	problem = $state<string | null>(null);
	/** The issue just filed, to go to. */
	filed = $state.raw<Issue | null>(null);

	#opened = false;
	/** The line the form started with, which a change of kind may replace while nothing else is written. */
	#start = '';

	/**
	 * The form is open: pick up what this tab was writing, or start one of
	 * this kind with a line saying what it is about (`start`).
	 */
	open(kind: Kind, start: string) {
		this.kind = kind;
		if (!this.#opened) {
			this.#opened = true;
			const kept = readDraft();
			if (kept && (kept.title.trim() || kept.body.trim())) {
				this.title = kept.title;
				this.body = kept.body;
			} else {
				this.body = start;
			}
		} else if (!this.title.trim() && (!this.body.trim() || this.body === this.#start)) {
			this.body = start;
		}
		this.#start = start;
		if (this.status === 'filed') {
			this.status = 'writing';
			this.filed = null;
		}
		this.problem = null;
	}

	/** Keep what is typed, in this tab. */
	save() {
		keep(DRAFT, { title: this.title, body: this.body, kind: this.kind });
	}

	/** Once signed in and back from their server: finish filing if that was what they were doing. */
	async resume() {
		if (!takePending()) return;
		if (account.status !== 'in' || account.filing === 'no') return;
		await this.file();
	}

	async file() {
		const session = account.session;
		const draft = { title: this.title, body: this.body };
		const wrong = problemWith(draft);
		if (wrong) {
			this.problem = wrong;
			return;
		}
		if (!session || this.status === 'filing') return;
		this.save();
		if (account.filing === 'no') {
			keep(PENDING, Date.now());
			await account.allowFiling();
			return;
		}
		this.status = 'filing';
		this.problem = null;
		try {
			const repo = await forge.enter();
			const issue = await fileIssue(session, repo, draft);
			if (session !== account.session) return;
			forge.filed(issue);
			this.filed = issue;
			this.status = 'filed';
			this.title = '';
			this.body = '';
			keep(DRAFT, null);
		} catch (e) {
			if (session !== account.session) return;
			this.status = 'writing';
			const { error, status } = refusalOf(e);
			if (e instanceof XrpcError && e.nsid === 'com.atproto.server.getServiceAuth') {
				if (missingScope(error) || status === 403 || status === 401) {
					// Not allowed after all: the button now says so, and asks.
					account.cannotFile();
					this.problem =
						'Your server didn’t give this site leave to file it. Allow it, and try again.';
					return;
				}
				this.problem = 'Your server didn’t answer. Try again in a moment.';
			} else if (notAllowed(error) || status === 403) {
				this.problem = `Tangled wouldn’t take it from this account${e instanceof Error && e.message ? `: ${e.message}` : '.'}`;
			} else {
				this.problem =
					'That didn’t go through. What you wrote is still here: try again in a moment.';
			}
			console.warn('Tangled: filing', e);
		}
	}
}

export const filing = new Filing();
