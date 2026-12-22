/**
 * The Tangled room's reading of the site's repository on Tangled (./tangled.ts).
 *
 * The repository is found once a page load, by the group's DID and the
 * name its page on Tangled has (TANGLED_URL in src/lib/site.ts). Then the
 * front's figures are read side by side: the languages, the stars, how many
 * changes the default branch has, the latest few, and the open issues.
 *
 * Folders, files, lists of issues, issues and their comments are each read
 * when first wanted and kept as the promise of them, so going back to one
 * shows it as it was (src/lib/ui/Skeleton.svelte does not wait twice for a
 * promise). Issues are read afresh after one is filed from here.
 *
 * Nothing is written by reading, and nothing here needs a sign-in.
 */

import { GROUP } from '#lib/atproto/config.ts';
import { TANGLED_URL } from '#lib/site.ts';
import {
	countIssues,
	countStars,
	findRepo,
	getBlob,
	getBranch,
	getEntry,
	getIssue,
	getTree,
	listComments,
	listCommits,
	listIssues,
	listLanguages,
	TICKET,
	type Comment,
	type Commit,
	type Issue,
	type Language,
	type Repo,
	type Tree
} from './tangled.ts';

/** The repository's name on Tangled: the last part of its page's address. */
export const REPO_NAME = TANGLED_URL?.split('/').filter(Boolean).at(-1) ?? null;

/** How many of the latest changes the front shows. */
const RECENT = 6;

export type File = {
	path: string;
	size: number;
	lastCommit?: Commit;
	/** The bytes, unless the file is too big to show here. */
	bytes: Uint8Array | null;
};

class Forge {
	repo = $state.raw<Repo | null>(null);
	status = $state<'idle' | 'finding' | 'ready' | 'failed'>('idle');
	problem = $state<string | null>(null);

	languages = $state.raw<Language[] | null>(null);
	stars = $state<number | null>(null);
	/** How many changes the default branch has, and its latest. */
	total = $state<number | null>(null);
	head = $state<string | null>(null);
	recent = $state.raw<Commit[] | null>(null);
	openCount = $state<number | null>(null);
	closedCount = $state<number | null>(null);
	/** Whether the knot that keeps the code didn't answer the front's reads. */
	knotDown = $state(false);
	/** The open issues the front lists, newest first. */
	open = $state.raw<Issue[] | null>(null);

	/** Every change, a page at a time, for the list of them. */
	history = $state.raw<Commit[]>([]);
	historyCursor = $state<string | null>(null);
	historyDone = $state(false);
	historyBusy = $state(false);
	historyFailed = $state(false);

	#found: Promise<Repo> | null = null;
	#trees = new Map<string, Promise<Tree>>();
	#files = new Map<string, Promise<File>>();
	#issues = new Map<string, Promise<{ issues: Issue[]; cursor: string | null }>>();
	#issue = new Map<string, Promise<Issue | null>>();
	#comments = new Map<string, Promise<Comment[]>>();
	/** Issues filed from this tab that Tangled's index hasn't listed yet. */
	#justFiled: Issue[] = [];

	/**
	 * Bumped by `retry`, and by an issue filed from here. The methods below
	 * read them, so a view that asks through one, in a `$derived`, asks
	 * again: a promise that failed is no longer kept, and the issues are
	 * read afresh, while what was read is handed back as it was.
	 */
	tries = $state(0);
	lists = $state(0);

	/** The branch everything is read from. */
	get ref(): string {
		return this.repo?.defaultBranch ?? 'main';
	}

	/** Find the repository, and read the front's figures. Once a page load, unless it failed. */
	enter(): Promise<Repo> {
		if (this.#found) return this.#found;
		// The views ask through here from inside a `$derived`, where state can't
		// be set, so what they would set waits for the moment after.
		if (!REPO_NAME) {
			const problem = 'The site doesn’t name a repository on Tangled.';
			queueMicrotask(() => {
				this.status = 'failed';
				this.problem = problem;
			});
			return Promise.reject(new Error(problem));
		}
		const found = findRepo(GROUP.did, REPO_NAME);
		this.#found = found;
		queueMicrotask(() => {
			if (this.#found !== found || this.status === 'ready') return;
			this.status = 'finding';
			this.problem = null;
		});
		found.then(
			(repo) => {
				this.repo = repo;
				this.status = 'ready';
				this.#front(repo);
			},
			(e: unknown) => {
				console.warn('Tangled', e);
				this.#found = null;
				this.status = 'failed';
				this.problem = 'Tangled couldn’t be reached just now, so the code can’t be shown.';
			}
		);
		return found;
	}

	/** Try again after Tangled or the knot couldn't be reached. */
	retry() {
		this.tries++;
		if (this.repo) this.#front(this.repo);
		else this.enter().catch(() => {});
	}

	#front(repo: Repo) {
		const quietly = <T>(p: Promise<T>, set: (value: T) => void) =>
			p.then(set, (e: unknown) => console.warn('Tangled', e));
		// The knot keeps the code, and the index the rest: either can be down while the other answers.
		const fromKnot = <T>(p: Promise<T>, set: (value: T) => void) =>
			p.then(
				(value) => {
					set(value);
					this.knotDown = false;
				},
				(e: unknown) => {
					console.warn('Tangled', e);
					this.knotDown = true;
				}
			);
		this.knotDown = false;
		fromKnot(listLanguages(repo, this.ref), (l) => (this.languages = l));
		quietly(countStars(repo), (n) => (this.stars = n));
		fromKnot(getBranch(repo, this.ref), (b) => {
			this.total = b.totalCommits;
			this.head = b.hash;
		});
		fromKnot(listCommits(repo, this.ref, { limit: RECENT }), (r) => (this.recent = r.commits));
		this.#readOpen(repo);
	}

	#readOpen(repo: Repo) {
		const quietly = <T>(p: Promise<T>, set: (value: T) => void) =>
			p.then(set, (e: unknown) => console.warn('Tangled', e));
		quietly(countIssues(repo, 'open'), (n) => (this.openCount = n));
		quietly(countIssues(repo, 'closed'), (n) => (this.closedCount = n));
		quietly(this.issues('open'), (r) => (this.open = r.issues));
	}

	/** A folder, '' for the top. */
	tree(path: string): Promise<Tree> {
		void this.tries;
		let p = this.#trees.get(path);
		if (!p) {
			p = this.enter().then((repo) => getTree(repo, this.ref, path));
			p.catch(() => this.#trees.delete(path));
			this.#trees.set(path, p);
		}
		return p;
	}

	/** A file: its size, the last change to it, and its bytes unless there are too many to show. */
	file(path: string, max: number): Promise<File> {
		void this.tries;
		let p = this.#files.get(path);
		if (!p) {
			p = this.enter().then(async (repo) => {
				const entry = await getEntry(repo, this.ref, path);
				const bytes = entry.size <= max ? await getBlob(repo, this.ref, path) : null;
				return { path, size: entry.size, lastCommit: entry.lastCommit, bytes };
			});
			p.catch(() => this.#files.delete(path));
			this.#files.set(path, p);
		}
		return p;
	}

	/** The issues, open or closed, newest first: the first page of them. */
	issues(state: 'open' | 'closed'): Promise<{ issues: Issue[]; cursor: string | null }> {
		void this.tries;
		void this.lists;
		let p = this.#issues.get(state);
		if (!p) {
			p = this.enter()
				.then((repo) => listIssues(repo, { state, limit: 100 }))
				.then((r) => {
					if (state !== 'open') return r;
					// Filed from this tab and not yet in Tangled's index: kept at the top until it is.
					const listed = new Set(r.issues.map((i) => i.key));
					this.#justFiled = this.#justFiled.filter((i) => !listed.has(i.key));
					return { ...r, issues: [...this.#justFiled, ...r.issues] };
				});
			p.catch(() => this.#issues.delete(state));
			this.#issues.set(state, p);
		}
		return p;
	}

	/** One issue, by its record key. */
	issue(key: string): Promise<Issue | null> {
		void this.tries;
		let p = this.#issue.get(key);
		if (!p) {
			p = this.enter().then((repo) => getIssue(`at://${repo.did}/${TICKET}/${key}`));
			p.catch(() => this.#issue.delete(key));
			this.#issue.set(key, p);
		}
		return p;
	}

	/** The comments on an issue, oldest first. */
	comments(uri: string): Promise<Comment[]> {
		void this.tries;
		let p = this.#comments.get(uri);
		if (!p) {
			p = listComments(uri);
			p.catch(() => this.#comments.delete(uri));
			this.#comments.set(uri, p);
		}
		return p;
	}

	/** The next page of every change. */
	async more() {
		if (this.historyBusy || this.historyDone) return;
		this.historyBusy = true;
		this.historyFailed = false;
		try {
			const repo = await this.enter();
			const page = await listCommits(repo, this.ref, {
				limit: 40,
				cursor: this.historyCursor ?? undefined
			});
			// The cursor is the last change of the page before, which the knot may send again.
			const seen = new Set(this.history.map((c) => c.hash));
			this.history = [...this.history, ...page.commits.filter((c) => !seen.has(c.hash))];
			this.historyCursor = page.cursor ?? null;
			this.historyDone = !page.cursor || !page.commits.length;
		} catch (e) {
			console.warn('Tangled', e);
			this.historyFailed = true;
		} finally {
			this.historyBusy = false;
		}
	}

	/** An issue was just filed from here: read the issues again, with it among them. */
	filed(issue: Issue) {
		this.#justFiled = [issue, ...this.#justFiled.filter((i) => i.key !== issue.key)];
		this.#issues.clear();
		this.lists++;
		this.#issue.set(issue.key, Promise.resolve(issue));
		this.open = [issue, ...(this.open ?? []).filter((i) => i.key !== issue.key)];
		this.openCount = (this.openCount ?? 0) + 1;
		// The index takes a moment to hear of a new issue: ask it again shortly,
		// and hand the list over once it is in, so a view showing it doesn't wait.
		setTimeout(() => {
			this.#issues.clear();
			this.issues('open').then(
				(r) => {
					this.open = r.issues;
					this.#issues.set('open', Promise.resolve(r));
					this.lists++;
				},
				() => {}
			);
		}, 5000);
	}
}

export const forge = new Forge();
