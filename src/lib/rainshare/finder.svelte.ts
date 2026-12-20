/**
 * The signed-in member's repos, for the Rainshare room's asking form: what
 * they have on Tangled and knotless, found by their DID, and on GitHub, by a
 * username. Each forge is asked once, with Rainshare's own code (./kit.js),
 * through its public API: nothing is signed in to and nothing is written.
 *
 * The GitHub username is whatever the member types here, kept in this
 * browser, or else the one they gave rainshare.dev in its settings (a public
 * record in their own account). It isn't checked: it only says whose public
 * repos to list.
 */

import {
	githubIssueSubject,
	githubIssues,
	githubLogin,
	githubLoginOf,
	githubRepoSubject,
	githubRepos,
	knotlessIssueSubject,
	knotlessIssues,
	knotlessRepoSubject,
	knotlessRepos,
	tangledIssueSubject,
	tangledIssues,
	tangledRepoSubject,
	tangledRepos,
	type Subject
} from './kit.js';

export type Forge = 'tangled' | 'knotless' | 'github';
export const FORGES: readonly Forge[] = ['tangled', 'knotless', 'github'];
export const FORGE_NAMES: Record<Forge, string> = {
	tangled: 'Tangled',
	knotless: 'knotless',
	github: 'GitHub'
};

/** An open issue on one of the member's repos, as the form offers it. */
export type Issue = {
	key: string;
	title: string;
	/** GitHub's number for it. */
	number?: number;
	/** What it says, where the list gave it (knotless's doesn't). */
	body: string;
	subject: Subject;
};

/** One of the member's repos, on whichever forge. */
export type Repo = {
	key: string;
	forge: Forge;
	name: string;
	description: string;
	subject: Subject;
	issues: () => Promise<Issue[]>;
};

export type Listing<T> =
	{ state: 'idle' } | { state: 'loading' } | { state: 'failed' } | { state: 'ready'; items: T[] };

const IDLE = { state: 'idle' } as const;
const LOGIN_KEY = 'simcluster:rainshare-github';

const tangled = (r: Awaited<ReturnType<typeof tangledRepos>>[number]): Repo => ({
	key: `tangled ${r.repoDid}`,
	forge: 'tangled',
	name: r.name,
	description: r.description,
	subject: tangledRepoSubject(r),
	issues: async () =>
		(await tangledIssues(r.repoDid)).map((i) => ({
			key: i.uri,
			title: i.title,
			body: i.body,
			subject: tangledIssueSubject(r.repoDid, i, r.url)
		}))
});

const knotless = (r: Awaited<ReturnType<typeof knotlessRepos>>[number]): Repo => ({
	key: `knotless ${r.uri}`,
	forge: 'knotless',
	name: r.name,
	description: r.description,
	subject: knotlessRepoSubject(r),
	issues: async () =>
		(await knotlessIssues(r.uri)).map((i) => ({
			key: i.uri,
			title: i.title,
			body: i.body,
			subject: knotlessIssueSubject(r.url, i.uri)
		}))
});

const github = (r: Awaited<ReturnType<typeof githubRepos>>[number]): Repo => ({
	key: `github ${r.name}`,
	forge: 'github',
	name: r.name,
	description: r.description,
	subject: githubRepoSubject(r),
	issues: async () =>
		(await githubIssues(r.name)).map((i) => ({
			key: i.url,
			title: i.title,
			number: i.number,
			body: i.body,
			subject: githubIssueSubject(r.name, i)
		}))
});

function stored(): string | null {
	try {
		return localStorage.getItem(LOGIN_KEY);
	} catch {
		return null;
	}
}

function store(login: string) {
	try {
		localStorage.setItem(LOGIN_KEY, login);
	} catch {
		/* private browsing: it's asked for again next time */
	}
}

export class Finder {
	readonly did: string;
	lists = $state<Record<Forge, Listing<Repo>>>({ tangled: IDLE, knotless: IDLE, github: IDLE });
	/** The GitHub username whose repos are listed, if there is one. */
	login = $state<string | null>(null);
	/** Where it came from: typed here, or the member's Rainshare settings. */
	loginFrom = $state<'here' | 'rainshare' | null>(null);
	/** Whether the GitHub username is still being looked for. */
	lookingForLogin = $state(false);
	#started = false;
	/** Each forge's latest listing, so an answer to an earlier one (a username since changed) is dropped. */
	#runs: Record<Forge, number> = { tangled: 0, knotless: 0, github: 0 };

	constructor(did: string) {
		this.did = did;
	}

	/** Every repo found so far, forge by forge. */
	repos = $derived<Repo[]>(
		FORGES.flatMap((forge) => {
			const list = this.lists[forge];
			return list.state === 'ready' ? list.items : [];
		})
	);

	/** Look for the member's repos, the first time the form wants them. */
	start() {
		if (this.#started) return;
		this.#started = true;
		void this.#list('tangled', async () => (await tangledRepos(this.did)).map(tangled));
		void this.#list('knotless', async () => (await knotlessRepos(this.did)).map(knotless));
		void this.#findLogin();
	}

	async #findLogin() {
		const kept = stored();
		// '' is "none": they took the username away here, so Rainshare's isn't used either.
		if (kept !== null) {
			if (githubLogin(kept)) this.#useLogin(githubLogin(kept)!, 'here');
			return;
		}
		this.lookingForLogin = true;
		const theirs = await githubLoginOf(this.did).catch(() => null);
		this.lookingForLogin = false;
		if (theirs && !this.login) this.#useLogin(theirs, 'rainshare');
	}

	#useLogin(login: string, from: 'here' | 'rainshare') {
		this.login = login;
		this.loginFrom = from;
		void this.#list('github', async () => (await githubRepos(login)).map(github));
	}

	/** A GitHub username the member typed. False if it can't be one. */
	setLogin(typed: string): boolean {
		const login = githubLogin(typed);
		if (!login) return false;
		store(login);
		if (login.toLowerCase() === this.login?.toLowerCase() && this.lists.github.state !== 'failed') {
			this.loginFrom = 'here';
			return true;
		}
		this.#useLogin(login, 'here');
		return true;
	}

	/** Stop listing GitHub repos, and don't use Rainshare's username for it in this browser. */
	forgetLogin() {
		store('');
		this.#runs.github++;
		this.login = null;
		this.loginFrom = null;
		this.lists.github = IDLE;
	}

	async #list(forge: Forge, get: () => Promise<Repo[]>) {
		const run = ++this.#runs[forge];
		this.lists[forge] = { state: 'loading' };
		try {
			const items = await get();
			if (run === this.#runs[forge]) this.lists[forge] = { state: 'ready', items };
		} catch (e) {
			console.warn('Rainshare repos', forge, e);
			if (run === this.#runs[forge]) this.lists[forge] = { state: 'failed' };
		}
	}
}
