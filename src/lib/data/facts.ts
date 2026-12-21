import { GAME_IDS, standings } from '#lib/arcade/board.ts';
import { leftText, lengthWord, sitEnd, sitsOf, timeText, type Sit } from '#lib/meditation/sits.ts';
import type { RoomId } from '#lib/rooms.ts';
import { promptOfDay } from './prompts.ts';
import { isOpen } from './polls.ts';
import { count, ordinal, timeAgo } from './text.ts';
import type { Db, Me } from './types.ts';

/**
 * A few lines on what is going on in a room, for the card of a room picked
 * on Home. No previews: counts and the latest thing. `inside` is who is in
 * the room now, which the meditation room reads for the sit under way.
 */
export function roomFacts(
	room: RoomId,
	db: Db,
	me: Me | null,
	now: number,
	inside: readonly { sit: Sit | null }[] = []
): string[] {
	switch (room) {
		case 'chat': {
			const last = db.messages.at(-1);
			return [
				count(db.messages.length, 'message'),
				...(last ? [`Last one ${timeAgo(last.at, now)}`] : [])
			];
		}
		case 'forum': {
			const newest = [...db.threads].sort((a, b) => b.at - a.at)[0];
			return [
				`${count(db.threads.length, 'thread')}, ${count(db.replies.length, 'reply', 'replies')}`,
				...(newest ? [`Newest: ${newest.title}`] : [])
			];
		}
		case 'polls': {
			const open = db.polls.filter((poll) => isOpen(poll, now)).length;
			const newest = db.polls.at(-1);
			return [
				`${count(db.polls.length, 'poll')}, ${open.toLocaleString()} open`,
				...(newest ? [`Newest: ${newest.question}`] : [])
			];
		}
		case 'lab': {
			const top = [...db.experiments].sort(
				(a, b) => b.votes.length - a.votes.length || b.at - a.at
			)[0];
			return [
				count(db.experiments.length, 'experiment'),
				...(top && top.votes.length ? [`Most upvoted: ${top.title}`] : [])
			];
		}
		case 'arcade': {
			const table = standings(db.scores, 0, Infinity);
			const place = me ? table.findIndex((row) => row.by.id === me.id) : -1;
			const last = db.scores.reduce((latest, s) => Math.max(latest, s.at), 0);
			return [
				count(GAME_IDS.length, 'game'),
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
		case 'whiteboard': {
			const strokes = db.drawings.reduce((sum, d) => sum + d.strokes.length, 0);
			if (!strokes && !db.notes.length) return ['Nothing on it yet'];
			const last = Math.max(
				db.drawings.at(-1)?.at ?? 0,
				db.notes.reduce((most, n) => Math.max(most, n.moved), 0)
			);
			return [
				`${count(db.notes.length, 'note')}, ${count(strokes, 'stroke')}`,
				`Last change ${timeAgo(last, now)}`
			];
		}
		case 'rainshare':
			// Its asks are in a space of its own, opened only on its page, so it says what it is for.
			return ['What members want made or need a hand with', 'Point your agent at one'];
		case 'forge':
			// What is in it is read from Tangled on its page, so it says what it is for.
			return ['The site’s code, read from Tangled', 'Report a problem or suggest something'];
		case 'meditation': {
			// The sit that leads: the one the room's page shows first.
			const circle = sitsOf(inside, now)[0];
			if (!circle)
				return ['Sit together, with a bell at the start and the end', 'Begin a sit, or join one'];
			const { sit, people } = circle;
			return [
				circle.phase === 'gathering'
					? `A ${lengthWord(sit.minutes)} sit begins at ${timeText(sit.start)}`
					: `A sit is under way, ${leftText(sitEnd(sit) - now)}`,
				`${people.length.toLocaleString()} sitting`
			];
		}
		case 'landmarks':
			return ['Top Chicken, Norvid’s museum and BiskBot', 'A room each, with their history'];
	}
}
