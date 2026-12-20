import { REPO_URL } from '#lib/site.ts';
import { HOUSE, type Db } from './types.ts';

/**
 * What each room holds before anyone has written anything. Nothing here is
 * made up on a member's behalf: it is the site introducing itself, and the
 * Lab listing the experiments that really are in this repository.
 */
export function seed(now: number): Db {
	return {
		v: 1,
		messages: [
			{
				id: 'seed-hello',
				by: HOUSE,
				at: now,
				text: 'Welcome to the practice chat. What you write here is saved in this browser only, so nobody else can read it. Members who sign in get the group’s shared rooms instead.'
			}
		],
		threads: [
			{
				id: 'seed-start',
				by: HOUSE,
				at: now,
				title: 'Start here: what this site is',
				body: [
					'This is the simcluster group site. It has six rooms: a live chat, this forum, a lab for experiments, an arcade, icebreakers, and the map of our social graph.',
					'These are the practice rooms: posts, votes and scores are kept in your own browser, so each person sees only their own. Members of the group who sign in with their atproto account get the shared rooms, where everyone in the group sees the same thing.',
					`The code is open: ${REPO_URL}. Fork it, send a pull request, add a room.`
				].join('\n\n')
			},
			{
				id: 'seed-next',
				by: HOUSE,
				at: now - 60_000,
				title: 'What should we build next?',
				body: 'Ideas for rooms, games for the arcade, things the map should show. Reply with what you would like to see here.'
			}
		],
		replies: [],
		experiments: [
			{
				id: 'seed-map',
				by: HOUSE,
				at: now,
				title: 'The simcluster map',
				about:
					'Our mutual follows drawn as a map you can zoom and search, with the communities inside it.',
				url: '/map',
				votes: []
			},
			{
				id: 'seed-circle',
				by: HOUSE,
				at: now - 60_000,
				title: 'Perfect circle',
				about: 'Draw a circle freehand and see how round it really is.',
				url: '/arcade/circle',
				votes: []
			},
			{
				id: 'seed-reaction',
				by: HOUSE,
				at: now - 120_000,
				title: 'Reaction time',
				about: 'Five rounds of waiting for the colour to change.',
				url: '/arcade/reaction',
				votes: []
			}
		],
		scores: [],
		answers: []
	};
}
