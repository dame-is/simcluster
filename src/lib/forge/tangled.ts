/**
 * Reading the site's own repository on Tangled, from the visitor's browser.
 *
 * Tangled keeps a repository as an atproto account of its own, with its own
 * DID, hosted by a knot: a server that keeps the git repository and serves
 * it over XRPC (`org.tangled.git.*`). Tangled's index, at api.tangled.org,
 * finds a repository by its owner and name and lists its issues and their
 * comments. Both answer any site's browser (they send
 * `Access-Control-Allow-Origin: *`) and need no sign-in to read a public
 * repository. The methods are in Tangled's own lexicons and docs:
 * https://tangled.org/tangled.org/core (lexicons/org/tangled/,
 * docs/src/content/docs/api/). docs/forge.md says what was tried.
 *
 * Writing an issue goes through the knot too, as the person: ./file.ts.
 */

import { remote } from '#lib/atproto/xrpc.ts';

/** Tangled's index of repositories, issues and comments. */
export const TANGLED_API = 'https://api.tangled.org';

/** Tangled's own pages, for a link to the same thing there. */
export const TANGLED_WEB = 'https://tangled.org';

/** The collection an issue is a record of. A pull request is the same record with a target branch. */
export const TICKET = 'org.tangled.track.ticket';

/** A repository on Tangled, as the room needs it. */
export type Repo = {
	/** The repository's own DID, which every knot method takes. */
	did: string;
	/** The host of the knot that keeps it. */
	knot: string;
	/** Its owner's DID, and its name under the owner. */
	owner: string;
	name: string;
	defaultBranch: string;
	description: string;
	/** Whether Tangled takes issues and pull requests from anyone ("anyone"), as its manifest says. */
	policy: string | null;
};

/** Who made a commit and when, as git has it: a name and an address, not an account. */
export type Signature = { name: string; email: string; when: string };

export type Commit = {
	hash: string;
	message: string;
	author: Signature;
	committer: Signature;
};

export type Entry = {
	name: string;
	/** Git's mode: 0040000 a folder, 0100644 a file, 0100755 one that runs, 0120000 a link, 0160000 another repository. */
	mode: string;
	size: number;
	lastCommit?: Commit;
};

export type Tree = { entries: Entry[]; lastCommit?: Commit };

export type Language = { name: string; size: number; percentage: number };

/** An issue, as the room lists it. */
export type Issue = {
	uri: string;
	cid: string;
	/** Its record key, which is its address on Tangled and here. */
	key: string;
	title: string;
	body: string;
	state: 'open' | 'closed';
	/** Who opened it, where Tangled can tell. */
	author: string | null;
	createdAt: string;
	comments: number;
};

export type Comment = {
	uri: string;
	body: string;
	createdAt: string;
	/** Who wrote it: Tangled's `editor`, since a comment's address names the repository. */
	author: string | null;
	replyTo: string | null;
};

type Query = Record<string, string | number | undefined>;

/**
 * How long a read waits for an answer before it is given up as failed. A
 * knot that is down can leave a request open for a minute or more, and the
 * room would show its bones all that time with no way to try again.
 */
export const WAIT = 20_000;

const waiting = (signal?: AbortSignal) => signal ?? AbortSignal.timeout(WAIT);

const api = <T>(nsid: string, query: Query, signal?: AbortSignal) =>
	remote<T>(TANGLED_API, nsid, { query, signal: waiting(signal) });

const knot = <T>(repo: Repo, nsid: string, query: Query, signal?: AbortSignal) =>
	remote<T>(`https://${repo.knot}`, nsid, {
		query: { repo: repo.did, ...query },
		signal: waiting(signal)
	});

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** The words of a Tangled markdown field, which is an object with `text`, or a plain string in older records. */
export const textOf = (v: unknown): string =>
	typeof v === 'string' ? v : v && typeof v === 'object' ? str((v as { text?: unknown }).text) : '';

/** The DID and record key in an at:// address. */
export function partsOf(uri: string): { did: string; collection: string; key: string } | null {
	const m = /^at:\/\/(did:[a-z]+:[^/]+)\/([^/]+)\/([^/?#]+)$/.exec(uri);
	return m ? { did: m[1], collection: m[2], key: m[3] } : null;
}

/** Find a repository by its owner's DID and its name. */
export async function findRepo(owner: string, name: string, signal?: AbortSignal): Promise<Repo> {
	const r = await api<{
		uri: string;
		knot?: string;
		defaultBranch?: string;
		value?: {
			description?: string;
			contributionPolicy?: string;
			declaration?: { owner?: string; name?: string };
		};
	}>('org.tangled.repo.getRepoByName', { owner, name }, signal);
	const did = partsOf(r.uri)?.did;
	if (!did || !r.knot) throw new Error('Tangled answered without the repository’s DID or knot.');
	return {
		did,
		knot: r.knot,
		owner: str(r.value?.declaration?.owner, owner),
		name: str(r.value?.declaration?.name, name),
		defaultBranch: str(r.defaultBranch, 'main'),
		description: str(r.value?.description),
		policy: r.value?.contributionPolicy ?? null
	};
}

export const getTree = (repo: Repo, ref: string, path: string, signal?: AbortSignal) =>
	knot<Tree>(repo, 'org.tangled.git.getTree', { ref, path }, signal);

/** A file's size and the last change to it. */
export const getEntry = (repo: Repo, ref: string, path: string, signal?: AbortSignal) =>
	knot<{ name: string; mode: string; size: number; lastCommit?: Commit }>(
		repo,
		'org.tangled.git.getEntry',
		{ ref, path },
		signal
	);

/** The address of a file's bytes, as the knot serves them. */
export const blobUrl = (repo: Repo, ref: string, path: string) =>
	`https://${repo.knot}/xrpc/org.tangled.git.getBlob?${new URLSearchParams({ repo: repo.did, ref, path })}`;

/** A file's bytes. */
export async function getBlob(
	repo: Repo,
	ref: string,
	path: string,
	signal?: AbortSignal
): Promise<Uint8Array> {
	const res = await fetch(blobUrl(repo, ref, path), {
		credentials: 'omit',
		signal: waiting(signal)
	});
	if (!res.ok) throw new Error(`The knot didn’t send the file (${res.status}).`);
	return new Uint8Array(await res.arrayBuffer());
}

/** Changes reachable from `ref`, newest first, a page at a time. */
export const listCommits = (
	repo: Repo,
	ref: string,
	options: { cursor?: string; limit?: number; path?: string } = {},
	signal?: AbortSignal
) =>
	knot<{ commits: Commit[]; cursor?: string }>(
		repo,
		'org.tangled.git.listCommits',
		{ ref, limit: options.limit ?? 30, cursor: options.cursor, path: options.path || undefined },
		signal
	);

/** A branch's latest change, and how many changes it has in all. */
export const getBranch = (repo: Repo, name: string, signal?: AbortSignal) =>
	knot<{ name: string; hash: string; totalCommits: number }>(
		repo,
		'org.tangled.git.getBranch',
		{ name },
		signal
	);

export const listLanguages = (repo: Repo, ref: string, signal?: AbortSignal) =>
	knot<{ languages: Language[] }>(repo, 'org.tangled.git.listLanguages', { ref }, signal).then(
		(r) => r.languages ?? []
	);

/** How many people have starred it on Tangled. */
export const countStars = (repo: Repo, signal?: AbortSignal) =>
	api<{ count: number }>('org.tangled.feed.countStars', { subject: repo.did }, signal).then(
		(r) => r.count
	);

export const countIssues = (repo: Repo, state: 'open' | 'closed', signal?: AbortSignal) =>
	api<{ count: number }>('org.tangled.repo.countIssues', { subject: repo.did, state }, signal).then(
		(r) => r.count
	);

/** An issue as Tangled's index lists it, or null for anything that isn't one. */
export function issueOf(item: unknown): Issue | null {
	if (!item || typeof item !== 'object') return null;
	const x = item as Record<string, unknown>;
	const value = (x.value ?? {}) as Record<string, unknown>;
	const uri = str(x.uri);
	const key = partsOf(uri)?.key;
	// A pull request is a ticket with a target branch: not an issue.
	if (!key || value.targetBranch) return null;
	const state = str(x.state, str(value.state));
	return {
		uri,
		cid: str(x.cid),
		key,
		title: textOf(value.title).trim() || 'Untitled issue',
		body: textOf(value.body),
		state: state === 'open' ? 'open' : 'closed',
		author: str(x.author) || null,
		createdAt: str(value.createdAt),
		comments: typeof x.commentCount === 'number' ? x.commentCount : 0
	};
}

export async function listIssues(
	repo: Repo,
	options: { state?: 'open' | 'closed'; cursor?: string; limit?: number } = {},
	signal?: AbortSignal
): Promise<{ issues: Issue[]; cursor: string | null }> {
	const r = await api<{ items?: unknown[]; cursor?: string }>(
		'org.tangled.repo.listIssues',
		{ subject: repo.did, state: options.state, cursor: options.cursor, limit: options.limit ?? 50 },
		signal
	);
	return {
		issues: (r.items ?? []).map(issueOf).filter((i): i is Issue => !!i),
		cursor: r.cursor ?? null
	};
}

/** One issue, by its address. */
export async function getIssue(uri: string, signal?: AbortSignal): Promise<Issue | null> {
	const r = await api<Record<string, unknown>>('org.tangled.track.getTicketView', { uri }, signal);
	const author = (r.author ?? {}) as Record<string, unknown>;
	const key = partsOf(str(r.uri))?.key;
	if (!key || r.targetBranch) return null;
	return {
		uri: str(r.uri),
		cid: str(r.cid),
		key,
		title: textOf(r.title).trim() || 'Untitled issue',
		body: textOf(r.body),
		state: str(r.state) === 'open' ? 'open' : 'closed',
		author: str(author.did) || null,
		createdAt: str(r.createdAt),
		comments: 0
	};
}

/** The comments on an issue, oldest first. */
export async function listComments(subject: string, signal?: AbortSignal): Promise<Comment[]> {
	const r = await api<{ items?: Record<string, unknown>[] }>(
		'org.tangled.feed.listComments',
		{ subject, order: 'asc', limit: 100 },
		signal
	);
	return (r.items ?? []).map((c) => ({
		uri: str(c.uri),
		body: textOf(c.body),
		createdAt: str(c.createdAt),
		author: str(c.editor) || null,
		replyTo: str((c.replyTo as { uri?: unknown } | undefined)?.uri) || null
	}));
}
