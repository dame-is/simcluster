/**
 * Pokes: a way to get the attention of someone who is around, above all
 * someone who has the site open and is looking elsewhere (docs/atproto.md,
 * "Pokes"). A poke is a `vote` record in the rooms space with POKE_EMOJI on
 * the poked member's presence record, read by src/lib/atproto/records.ts.
 * So it needed no new collection, nobody had to sign in again for it, and a
 * copy of the site from before there were pokes reads one as a reaction to
 * something it doesn't show.
 *
 * What is here says how long a poke knocks and how soon the same person can
 * be poked again, and works out which pokes are waiting for a member.
 * ./poke.svelte.ts keeps which of them they have answered and ./Poked.svelte
 * is the card that knocks. Pure, so it can be tested.
 */

/** The emoji a poke is written with: a hand pointing at someone. Stored, so it doesn't change. */
export const POKE_EMOJI = '👉';

/** How long before the same person can be poked again, and how long a poke answered keeps their next one quiet. */
export const POKE_REST = 5 * 60_000;

/**
 * How long a poke waits to be answered: as long as a tab out of sight goes
 * on saying its member is there (LINGER_MS in src/lib/atproto/records.ts),
 * so whoever comes back to one finds the card. After this only the
 * notifications have it.
 */
export const POKE_WINDOW = 60 * 60_000;

/**
 * Where the notification of a poke opens. Home, for a window opened by it;
 * a window already open stays on the page it is on, where the card is
 * showing (src/routes/+layout.svelte).
 */
export const POKE_PATH = '/#poked';

/** One member's poke of another, as the rooms read it: the vote record's id (`repo/rkey`), and both DIDs. */
export type Poke = { id: string; by: string; to: string; at: number };

/**
 * When `me` can poke `to` again: POKE_REST after their newest poke of them.
 * In the past, or -Infinity when there is none, they can now.
 */
export function restsUntil(pokes: readonly Poke[], me: string, to: string): number {
	let newest = -Infinity;
	for (const poke of pokes) {
		if (poke.by === me && poke.to === to) newest = Math.max(newest, poke.at);
	}
	return newest + POKE_REST;
}

/** A poke waiting for the member: who poked, and the poke the card stands for. */
export type Knock = { by: string; id: string; at: number };

/**
 * The pokes waiting for member `me`: one for each person who poked them in
 * the last POKE_WINDOW and whom they haven't answered, oldest first.
 *
 * `answered` has, by poker, the time of the newest poke of theirs that was
 * answered. A poke from them counts again only POKE_REST after that one,
 * which is as soon as the site lets them send another. Anyone can write a
 * record by hand, so the same holds for pokes not answered: of several from
 * one person, a later one knocks again only POKE_REST after the one before
 * it that did. However many records someone writes, they knock once in
 * five minutes.
 */
export function waitingPokes(
	pokes: readonly Poke[],
	me: string,
	now: number,
	answered: Readonly<Record<string, number>> = {}
): Knock[] {
	const from = new Map<string, Poke[]>();
	for (const poke of pokes) {
		if (poke.to !== me || poke.by === me || now - poke.at > POKE_WINDOW) continue;
		if (poke.at < (answered[poke.by] ?? -Infinity) + POKE_REST) continue;
		const list = from.get(poke.by);
		if (list) list.push(poke);
		else from.set(poke.by, [poke]);
	}
	const out: Knock[] = [];
	for (const [by, list] of from) {
		list.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
		let knock = list[0];
		for (const poke of list) if (poke.at >= knock.at + POKE_REST) knock = poke;
		out.push({ by, id: knock.id, at: knock.at });
	}
	return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/**
 * What answering everything from `by` leaves in `answered`: the time of
 * their newest poke of `me`, and nothing older than can still matter.
 */
export function answer(
	answered: Readonly<Record<string, number>>,
	pokes: readonly Poke[],
	me: string,
	by: string,
	now: number
): Record<string, number> {
	const kept = Object.entries(answered).filter(
		([, at]) => Number.isFinite(at) && now - at < POKE_WINDOW + POKE_REST
	);
	let newest = -Infinity;
	for (const poke of pokes) {
		if (poke.to === me && poke.by === by) newest = Math.max(newest, poke.at);
	}
	const next = Object.fromEntries(kept);
	if (Number.isFinite(newest)) next[by] = Math.max(newest, next[by] ?? -Infinity);
	return next;
}

/** What a poke says where there is only a line for it: a notification from the system, or the tab's title. */
export const pokeLine = (name: string) => `${name || 'Someone'} poked you`;
