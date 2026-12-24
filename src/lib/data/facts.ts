/** A few lines on what is going on in a room, for the card of a room picked on Home. No previews: counts and the latest thing. */

import { GAME_IDS, standings, type OtherBoard } from '#lib/arcade/board.ts';
import { ELSEWHERE_IDS } from '#lib/arcade/elsewhere.ts';
import type { RoomId } from '#lib/rooms.ts';
import { promptOfDay } from './prompts.ts';
import { isOpen } from './polls.ts';
import { count, ordinal, timeAgo } from './text.ts';
import type { Db, Me } from './types.ts';

/**
 * The Arcade's boards for games made elsewhere, and whether they have been
 * read (src/lib/arcade/elsewhere.svelte.ts). The standings count them, so
 * nothing is said of the standings without them.
 */
export type Elsewhere = { all: 'reading' | 'read' | 'failed'; boards: readonly OtherBoard[] };

/** What is on the Whiteboard, in Create: how much, and when it last changed. */
export function boardFacts(db: Db, now: number): string[] {
	const strokes = db.drawings.reduce((sum, d) => sum + d.strokes.length, 0);
	if (!strokes && !db.notes.length) return ['Nothing on the whiteboard yet'];
	const last = Math.max(
		db.drawings.at(-1)?.at ?? 0,
		db.notes.reduce((most, n) => Math.max(most, n.moved), 0)
	);
	return [
		`${count(db.notes.length, 'note')}, ${count(strokes, 'stroke')} on the whiteboard`,
		`Last change ${timeAgo(last, now)}`
	];
}

/** How many tapes are on the group's shelf, in Create's Music. */
export const shelfFact = (db: Db) =>
	db.tapes.length
		? `${count(db.tapes.length, 'tape')} on the group’s shelf`
		: 'Nothing on the group’s shelf yet';

export function roomFacts(
	room: RoomId,
	db: Db,
	me: Me | null,
	now: number,
	elsewhere: Elsewhere
): string[] {
	switch (room) {
		case 'chat': {
			const last = db.messages.at(-1);
			return [
				count(db.messages.length, 'message'),
				...(last ? [`Last one ${timeAgo(last.at, now)}`] : [])
			];
		}
		case 'polls': {
			const open = db.polls.filter((poll) => isOpen(poll, now)).length;
			const newest = db.polls.filter((poll) => !poll.veil).at(-1);
			return [
				`${count(db.polls.length, 'poll')}, ${open.toLocaleString()} open`,
				...(newest ? [`Newest: ${newest.question}`] : [])
			];
		}
		case 'arcade': {
			const { all, boards } = elsewhere;
			const table = all === 'read' ? standings(db.scores, 0, Infinity, boards) : [];
			const place = me ? table.findIndex((row) => row.by.id === me.id) : -1;
			const scores = [db.scores, ...boards.map((board) => board.scores)].flat();
			const last = scores.reduce((latest, s) => Math.max(latest, s.at), 0);
			return [
				count(GAME_IDS.length + ELSEWHERE_IDS.length, 'game'),
				...(all === 'reading' ? ['Adding up the standings…'] : []),
				...(table.length ? [`Top of the standings: ${table[0].by.name}`] : []),
				...(place >= 0 ? [`You: ${ordinal(place + 1)} of ${table.length}`] : []),
				...(last ? [`Last score ${timeAgo(last, now)}`] : [])
			];
		}
		case 'icebreakers': {
			const prompt = promptOfDay(now, db.questions);
			const answers = db.answers.filter((answer) => answer.prompt === prompt.id).length;
			return [
				`Today: ${prompt.text}`,
				answers ? `${count(answers, 'answer')} so far` : 'No answers yet'
			];
		}
		case 'feed':
			return [
				'Every account in the Directory, posting on Bluesky',
				'Live, and back as far as about a day and a half'
			];
		case 'listening':
			return [
				'What the cluster plays, from teal.fm and Rocksky',
				'Playing now, today and this week, and music made here'
			];
		case 'directory':
			return ['Every account the labels cover, with a page each', 'Search by name or handle'];
		case 'map':
			return [
				'The accounts of the simcluster and who follows whom',
				'Zoom in, search, compare any two'
			];
		// Create, whose id is the Whiteboard's (src/lib/rooms.ts). The shelf of tapes is left out while Music is open to admins only.
		case 'whiteboard':
			return [boardFacts(db, now)[0]];
		case 'redthat':
			// Its posts are in a space of its own, opened only on its page, so it says what it is for.
			return ['Links, pictures and posts, voted up or down', 'The same posts are on redth.at'];
		case 'forum':
			// It has closed, so it has no tile on Home to say anything on (CLOSED_ROOMS in src/lib/rooms.ts).
			return [];
		case 'rainshare':
			// Its asks are in a space of its own, opened only on its page, so it says what it is for.
			return ['What members want made or need a hand with', 'Point your agent at one'];
		case 'photos':
			// Its albums are in the group's Grain pool, opened only on its page, so it says what it is for.
			return ['Albums for members only', 'Galleries on Grain too'];
		case 'forge':
			// What is in it is read from Tangled on its page, so it says what it is for.
			return ['The site’s code, read from Tangled', 'Report a problem or suggest something'];
		case 'pairwise':
			// What it holds is Pairwise's, and asked for only on its page, so it says what it is for.
			return ['Meet one other member a week', 'You both say yes first'];
		case 'landmarks':
			return ['Top Chicken, Norvid’s museum and BiskBot', 'A room each, with their history'];
	}
}
