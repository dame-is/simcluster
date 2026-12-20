/**
 * BiskBot: rob (bisks.net) runs @buildthis.bisks.net. Tag it in a post with
 * an idea and it builds a small site with an AI coding agent, puts it up at
 * <name>.bisks.net and replies with the link. Asked again in the thread, it
 * works on the same site. It keeps a public record of every request it acts
 * on in its own repository (collection net.bisks.buildthis.request).
 *
 * The file in static/landmarks/bisk.json keeps those records, cut down:
 * never the brief the bot works from (it quotes whole threads), only what
 * was built, for whom, when and the bot's own note on it. The newest records
 * are read from the bot's repository on each visit (live.ts).
 *
 * Here: cutting a record down, and the tallies the room shows. Pure.
 */

export const BISK_COLLECTION = 'net.bisks.buildthis.request';

/** A build, as kept in the file. */
export type Build = {
	/** Rkey of the bot's record. */
	r: string;
	/** When it was built, in seconds since 1970. */
	t: number;
	/** The site's name: <name>.bisks.net, with a page in it after a slash. Missing when nothing was built. */
	s?: string;
	/** True when it changed a site that was already there. */
	e?: true;
	/** What came of it: 'success', 'partial', 'no_build', 'reaction', 'too_big', 'incomplete', 'maintenance'. */
	d: string;
	/** Who asked: an index into `people`. */
	p: number;
	/** The bot's note on what it did. */
	n?: string;
	/** The post that asked, when it is the asker's own (its rkey). */
	ask?: string;
};

/** Someone who asked: DID and handle. A handle with no dot is one of the bot's own jobs ("daily-slot"). */
export type Asker = [did: string, handle: string];

export type BiskFile = {
	gathered: string;
	bot: string;
	people: Asker[];
	/** Oldest first. */
	builds: Build[];
};

/** A record from the bot's repository, as listRecords gives it. */
export type BiskRecord = {
	uri: string;
	value: {
		site?: string;
		siteUrl?: string;
		note?: string | null;
		edit?: boolean | string;
		outcome?: string;
		disposition?: string;
		requester?: { did?: string; handle?: string };
		postUri?: string;
		builtAt?: string;
		createdAt?: string;
	};
};

const NOTE = 280;
/** A site's name, and a page in it for builds that made one ("lifeboat/media"). */
const SITE = /^[a-z0-9][a-z0-9-]{0,62}(?:\/[a-z0-9._-]+)*$/;

/** A record cut down to a build. Null when it names no asker or no time. */
export function toBuild(record: BiskRecord, person: (asker: Asker) => number): Build | null {
	const v = record.value;
	const did = v.requester?.did;
	const at = Date.parse(v.builtAt ?? v.createdAt ?? '');
	if (!did || !Number.isFinite(at)) return null;
	const build: Build = {
		r: record.uri.split('/').pop()!,
		t: Math.round(at / 1000),
		d: v.disposition ?? (v.outcome === 'shipped' ? 'success' : 'no_build'),
		p: person([did, v.requester?.handle ?? did])
	};
	const site = v.site?.toLowerCase();
	if (site && SITE.test(site) && v.outcome === 'shipped') build.s = site;
	if (v.edit === true || v.edit === 'true' || v.edit === 'True') build.e = true;
	const note = v.note?.replace(/\s+/g, ' ').trim();
	if (note) build.n = note.length > NOTE ? `${note.slice(0, NOTE - 1).trimEnd()}…` : note;
	const ask = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/.exec(v.postUri ?? '');
	if (ask && ask[1] === did) build.ask = ask[2];
	return build;
}

/** The builds in order, oldest first, each record once. */
export function mergeBuilds(...lists: readonly Build[][]): Build[] {
	const by = new Map<string, Build>();
	for (const list of lists) for (const build of list) by.set(build.r, build);
	return [...by.values()].sort((a, b) => a.t - b.t || a.r.localeCompare(b.r));
}

/** A site and every build of it. */
export type Site = {
	name: string;
	builds: Build[];
	/** Everyone who asked for work on it, first asker first. */
	people: number[];
	first: Build;
	last: Build;
};

export function siteUrl(name: string): string {
	const [host, ...path] = name.split('/');
	return `https://${host}.bisks.net${path.length ? `/${path.join('/')}` : ''}`;
}

/** Every site that was built, newest work first. */
export function sites(builds: readonly Build[]): Site[] {
	const by = new Map<string, Build[]>();
	for (const build of builds) {
		if (!build.s) continue;
		const list = by.get(build.s);
		if (list) list.push(build);
		else by.set(build.s, [build]);
	}
	return [...by.entries()]
		.map(([name, list]) => ({
			name,
			builds: list,
			people: [...new Set(list.map((b) => b.p))],
			first: list[0],
			last: list.at(-1)!
		}))
		.sort((a, b) => b.last.t - a.last.t);
}

/** Whether an asker is an account, not one of the bot's own scheduled jobs ("daily-slot"). */
export const isPerson = (asker: Asker) => asker[1].includes('.') || asker[1].startsWith('did:');

/** How many builds each asker got shipped, most first. */
export function askers(file: { people: Asker[] }, builds: readonly Build[]) {
	const by = new Map<number, { builds: number; sites: Set<string> }>();
	for (const build of builds) {
		if (!build.s) continue;
		const row = by.get(build.p) ?? { builds: 0, sites: new Set<string>() };
		row.builds++;
		row.sites.add(build.s);
		by.set(build.p, row);
	}
	return [...by.entries()]
		.map(([p, row]) => ({
			p,
			did: file.people[p][0],
			handle: file.people[p][1],
			builds: row.builds,
			sites: row.sites.size
		}))
		.sort((a, b) => b.builds - a.builds || a.handle.localeCompare(b.handle));
}

/** Shipped builds per week, Monday to Sunday in UTC: [week start (ms), count], with empty weeks filled in. */
export function weekly(builds: readonly Build[]): [number, number][] {
	const shipped = builds.filter((b) => b.s);
	if (!shipped.length) return [];
	const WEEK = 7 * 86_400_000;
	const monday = (ms: number) => {
		const d = new Date(ms);
		const day = (d.getUTCDay() + 6) % 7;
		return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
	};
	const counts = new Map<number, number>();
	for (const b of shipped) {
		const w = monday(b.t * 1000);
		counts.set(w, (counts.get(w) ?? 0) + 1);
	}
	const first = Math.min(...counts.keys());
	const last = Math.max(...counts.keys());
	const out: [number, number][] = [];
	for (let w = first; w <= last; w += WEEK) out.push([w, counts.get(w) ?? 0]);
	return out;
}
