/**
 * What the rooms keep. Plain records, so they can move to a shared store
 * (atproto records in the group's repo, a database, anything) without the
 * rooms changing: only src/lib/data/store.svelte.ts knows where they live.
 */

/** Whoever wrote something, as they were named when they wrote it. */
export type Author = { id: string; name: string };

/** The person using this browser. */
export type Me = Author;

export type Message = { id: string; by: Author; text: string; at: number };

export type Thread = { id: string; title: string; body: string; by: Author; at: number };

export type Reply = { id: string; thread: string; body: string; by: Author; at: number };

export type Experiment = {
	id: string;
	title: string;
	about: string;
	/** Where it lives: an https link, or a path on this site. */
	url: string;
	by: Author;
	at: number;
	/** The ids of the people who upvoted it. */
	votes: string[];
};

export type GameId = 'circle' | 'reaction';

export type Score = { id: string; game: GameId; value: number; by: Author; at: number };

export type Answer = { id: string; prompt: string; text: string; by: Author; at: number };

export type Db = {
	v: 1;
	messages: Message[];
	threads: Thread[];
	replies: Reply[];
	experiments: Experiment[];
	scores: Score[];
	answers: Answer[];
};

/** The site itself, as the author of what it starts each room with. */
export const HOUSE: Author = { id: 'house', name: 'simcluster' };
