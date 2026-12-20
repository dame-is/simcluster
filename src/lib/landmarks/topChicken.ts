/**
 * Top Chicken: once a day, the most-liked post from the accounts dave
 * (dave.9000ish.uk) follows and the accounts that follow him, among those
 * under 7,000 followers (the Grace Limit), is crowned. The idea comes from
 * Grace (gracekind.net) saying "gm top chickens" in 2024. Since 6 June 2026
 * the crown has been announced by @topchicken.bsky.social; before that, from
 * 8 May, by dave's own account. A labeler run by thebadcode.com
 * (@topchicken-labeler.bsky.social) labels the reigning chicken, the holder
 * of the all-time record and everyone who has ever held the crown.
 *
 * Here: reading a crown out of an announcement post, and the tallies the
 * room and people's pages show. Pure, so the gather script and the browser
 * read posts the same way (scripts/gather-landmarks.ts, live.ts).
 */

/** One crowning, as announced. */
export type Crown = {
	/** When the announcement was posted (ISO). */
	at: string;
	/** The announcement post. */
	post: string;
	/** The new Top Chicken. */
	did: string;
	/** Their handle as the announcement wrote it. */
	handle: string;
	/** Likes on the winning post when it was crowned. */
	likes: number;
	/** The winning post, when the announcement quoted it. */
	win: string | null;
	/** True when this crown set a new all-time high. */
	record: boolean;
	/** How many of the pool posted in the window, how big the pool was and how many posts they made. */
	posted?: number;
	pool?: number;
	posts?: number;
};

/** The parts of a post record an announcement is read from. */
export type PostRecord = {
	text?: string;
	createdAt?: string;
	facets?: { features?: { $type?: string; did?: string }[] }[];
	embed?: { $type?: string; record?: { uri?: string; record?: { uri?: string } } };
};

const HEAD = /^🐔 New Top Chicken! @(\S+?)[’']s post got ([\d,]+) likes?\./u;
const BEST = /All-time top chicken is (still|now) @?(\S+) with a score of ([\d,]+)/;
const WINDOW = /Window stats: ([\d,]+)\/([\d,]+) people posted; ([\d,]+) posts overall/;

const num = (s: string) => Number(s.replaceAll(',', ''));

/**
 * The crown an announcement post makes, or null for any other post (the
 * daily leaderboard, notes about the bot). The winner is the account the
 * post mentions (or, failing that, the author of the post it quotes), not
 * the handle in its text, since handles change.
 */
export function parseCrown(uri: string, record: PostRecord): Crown | null {
	const text = record.text ?? '';
	const head = HEAD.exec(text);
	if (!head || !record.createdAt) return null;
	const embed = record.embed;
	const quoted =
		embed?.$type === 'app.bsky.embed.record'
			? embed.record?.uri
			: embed?.$type === 'app.bsky.embed.recordWithMedia'
				? embed.record?.record?.uri
				: undefined;
	const win =
		quoted && /^at:\/\/did:[^/]+\/app\.bsky\.feed\.post\/[^/]+$/.test(quoted) ? quoted : null;
	// The very first announcement wrote the handle without linking it; its quoted post still says whose it was.
	const did =
		record.facets
			?.flatMap((facet) => facet.features ?? [])
			.find((feature) => feature.$type === 'app.bsky.richtext.facet#mention' && feature.did)?.did ??
		win?.split('/')[2];
	if (!did) return null;
	const best = BEST.exec(text);
	const window = WINDOW.exec(text);
	return {
		at: new Date(record.createdAt).toISOString(),
		post: uri,
		did,
		handle: head[1],
		likes: num(head[2]),
		win,
		record: best?.[1] === 'now',
		...(window ? { posted: num(window[1]), pool: num(window[2]), posts: num(window[3]) } : {})
	};
}

/** The crowns in order, oldest first, each announcement once. */
export function mergeCrowns(...lists: readonly Crown[][]): Crown[] {
	const byPost = new Map<string, Crown>();
	for (const list of lists) for (const crown of list) byPost.set(crown.post, crown);
	return [...byPost.values()].sort((a, b) => a.at.localeCompare(b.at));
}

/** What the labeler says of an account: one label each, the highest it holds. */
export type ChickenLabel = 'top-chicken' | 'tiptop-chicken' | 'top-chicken-alumni';

/** The snapshot in static/landmarks/top-chicken.json, written by scripts/gather-landmarks.ts. */
export type TopChickenFile = {
	gathered: string;
	/** The account that announces crowns, and the one that did before it. */
	bot: string;
	before: string;
	labeler: string;
	crowns: Crown[];
	/** Each winner's label from the labeler when the file was gathered. */
	labels: Record<string, ChickenLabel>;
};

/** One account's crowns. */
export type Chicken = {
	did: string;
	handle: string;
	crowns: Crown[];
	/** Their most-liked crowning. */
	best: Crown;
	first: Crown;
	last: Crown;
};

/** Everyone who has been Top Chicken, most crowns first, then the higher best, then the earlier first. */
export function chickens(crowns: readonly Crown[]): Chicken[] {
	const by = new Map<string, Crown[]>();
	for (const crown of crowns) {
		const list = by.get(crown.did);
		if (list) list.push(crown);
		else by.set(crown.did, [crown]);
	}
	return [...by.entries()]
		.map(([did, list]) => {
			const sorted = [...list].sort((a, b) => a.at.localeCompare(b.at));
			const best = sorted.reduce((a, b) => (b.likes > a.likes ? b : a));
			const last = sorted.at(-1)!;
			return { did, handle: last.handle, crowns: sorted, best, first: sorted[0], last };
		})
		.sort(
			(a, b) =>
				b.crowns.length - a.crowns.length ||
				b.best.likes - a.best.likes ||
				a.first.at.localeCompare(b.first.at)
		);
}

/** The day a crown was announced on, in UTC ('2026-06-06'). */
export const dayOf = (crown: Crown) => crown.at.slice(0, 10);

const DAY = 86_400_000;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);

/** A run of crowns on consecutive days by the same account. */
export type Reign = { did: string; handle: string; crowns: Crown[] };

/** Crowns held on consecutive days by one account, longest first, then the most recent. Only runs of two or more. */
export function reigns(crowns: readonly Crown[]): Reign[] {
	const out: Reign[] = [];
	let run: Crown[] = [];
	const close = () => {
		if (run.length > 1) out.push({ did: run[0].did, handle: run.at(-1)!.handle, crowns: run });
		run = [];
	};
	for (const crown of crowns) {
		const prev = run.at(-1);
		const next =
			prev && prev.did === crown.did && dayNumber(dayOf(crown)) - dayNumber(dayOf(prev)) <= 1;
		if (!next) close();
		run.push(crown);
	}
	close();
	return out.sort(
		(a, b) =>
			b.crowns.length - a.crowns.length || b.crowns.at(-1)!.at.localeCompare(a.crowns.at(-1)!.at)
	);
}

/** The crowns that set a new all-time high, in order: the record's history. */
export function records(crowns: readonly Crown[]): Crown[] {
	const out: Crown[] = [];
	let high = -1;
	for (const crown of crowns) {
		if (crown.likes > high) {
			out.push(crown);
			high = crown.likes;
		}
	}
	return out;
}

/** The middle value of a list of numbers (the mean of the middle two for an even count). */
export function median(values: readonly number[]): number {
	if (!values.length) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The days from the first crown to the last with no crown announced, oldest first. */
export function missedDays(crowns: readonly Crown[]): string[] {
	if (!crowns.length) return [];
	const have = new Set(crowns.map(dayOf));
	const from = dayNumber(dayOf(crowns[0]));
	const to = dayNumber(dayOf(crowns.at(-1)!));
	const out: string[] = [];
	for (let d = from; d <= to; d++) {
		const day = new Date(d * DAY).toISOString().slice(0, 10);
		if (!have.has(day)) out.push(day);
	}
	return out;
}

/** The web address of a post on bsky.app. */
export function postLink(uri: string): string | null {
	const m = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/.exec(uri);
	return m ? `https://bsky.app/profile/${m[1]}/post/${m[2]}` : null;
}
