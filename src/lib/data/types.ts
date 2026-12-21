/**
 * What the rooms keep, as the rooms use it: plain records, so the rooms
 * never deal with atproto themselves. Only src/lib/data/store.svelte.ts
 * knows where they live (the group's rooms space).
 */

import type { Reaction } from '#lib/talk/reactions.ts';

export type { Reaction, ReactionOn } from '#lib/talk/reactions.ts';

/** Whoever wrote something, as they were named when they wrote it. */
export type Author = { id: string; name: string };

/** The member using this browser. */
export type Me = Author;

export type Message = { id: string; by: Author; text: string; at: number };

/** A chat is the recent past: the newest lines kept, and the rooms let older ones go. */
export const CHAT_LINES = 400;

export type Thread = { id: string; title: string; body: string; by: Author; at: number };

/**
 * A reply in a forum thread. `parent` is the reply it answers (`repo/rkey`),
 * or null when it answers the thread itself. A parent that is no longer
 * there (deleted, or taken down) is still named, so the replies under it
 * keep their place.
 */
export type Reply = {
	id: string;
	thread: string;
	parent: string | null;
	body: string;
	by: Author;
	at: number;
};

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
	/** When each of them upvoted it, where the rooms know (src/lib/notifications reads this). */
	voted?: { by: string; at: number }[];
};

export type GameId = 'circle' | 'reaction' | 'seconds' | 'numbers' | 'targets' | 'typing';

export type Score = { id: string; game: GameId; value: number; by: Author; at: number };

/**
 * An answer to an icebreaker. `prompt` is the question's id: one of the
 * site's own (src/lib/data/prompts.ts), or a question a member added, by
 * its id in the rooms (`repo/rkey`).
 */
export type Answer = { id: string; prompt: string; text: string; by: Author; at: number };

/**
 * A reply to an icebreaker answer. Kept as a reply (net.simcluster.reply)
 * that points at the answer, the way a comment points at its poll. The
 * replies to an answer are one list, oldest first: none answers another.
 */
export type AnswerReply = { id: string; answer: string; body: string; by: Author; at: number };

/** A question a member added to the icebreakers' rotation. */
export type Question = { id: string; text: string; by: Author; at: number };

/** Who sees how a poll stands while it is open: the people who have voted, or everyone. */
export type PollResults = 'voters' | 'everyone';

/**
 * How a poll is voted in: one answer each, as many as each member likes,
 * or answers ranked in order of preference and counted by instant runoff.
 */
export type PollMethod = 'single' | 'multiple' | 'ranked';

export type Poll = {
	id: string;
	question: string;
	/** The answers to choose from, in order. A vote names one by its place here. */
	options: string[];
	method: PollMethod;
	results: PollResults;
	/** When voting stops, or null for a poll that stays open. */
	closes: number | null;
	by: Author;
	at: number;
	/**
	 * The votes that count: one a member, cast before the poll closed. Each
	 * names answers by their place in `options`: one in a single-answer
	 * poll, any number (at least one) otherwise, in order of preference in a
	 * ranked poll.
	 */
	votes: { by: string; picks: number[]; at?: number }[];
};

/** A comment on a poll. Kept as a reply (net.simcluster.reply) that points at the poll. */
export type Comment = { id: string; poll: string; body: string; by: Author; at: number };

/**
 * A colour on the whiteboard, as one of the palette's inks, so everyone sees
 * it in the palette they chose: `ink` is the colour of text, `data-1` to
 * `data-4` the palette's drawing inks (src/palettes.css).
 */
export type Ink = 'ink' | 'data-1' | 'data-2' | 'data-3' | 'data-4';

/** A sticky note's tint: one of the four drawing inks. */
export type NoteColor = Exclude<Ink, 'ink'>;

/**
 * One line on the whiteboard. A marker puts ink down; an eraser takes away
 * the ink under it that was drawn before it. `points` are x, y pairs one
 * after another, in board units (src/lib/board/board.ts).
 */
export type Stroke = { tool: 'marker' | 'eraser'; color: Ink; width: number; points: number[] };

/** Strokes one member drew close together, kept as one record. */
export type Drawing = { id: string; by: Author; at: number; strokes: Stroke[] };

export type Note = {
	id: string;
	by: Author;
	text: string;
	/** Its top left corner, in board units. */
	x: number;
	y: number;
	color: NoteColor;
	at: number;
	/** When it was last moved or changed (or written): the later, the higher it sits. */
	moved: number;
};

/**
 * A word tile in a poem, where the poet left it. `x` and `y` are its centre
 * in thousandths of the field's width and height; `rot` is degrees.
 */
export type PoemTile = {
	word: string;
	/** A word ending (s, ed, ing) that joins the tile before it. */
	fragment: boolean;
	x: number;
	y: number;
	rot: number;
	/** The posts the word was cut from, as at-uris. None for the words every kit has. */
	src: string[];
};

/**
 * The box round a poem's tiles when it was made, so it can be laid out at
 * any size with the same gaps (src/lib/poetry/layout.ts). `bx` to `bh` are in
 * the tiles' units; `aspect` is the box's width over its height times 1000,
 * `font` the tiles' type size over its width times 100000.
 */
export type PoemBoard = {
	aspect: number;
	font: number;
	bx: number;
	by: number;
	bw: number;
	bh: number;
};

/** A poem made in Post Poetry (net.simcluster.poem). */
export type Poem = {
	id: string;
	by: Author;
	/** Its title, or '' when it has none. */
	name: string;
	/** The tiles read in rows, a line to a row. */
	text: string;
	tiles: PoemTile[];
	board: PoemBoard | null;
	/** The posts its words were cut from. */
	sources: string[];
	/** When its words are the day's post: that day, as YYYY-MM-DD. */
	day: string | null;
	/** Its copy on Anisota, and the Bluesky post it was shared in, as at-uris, if the poet made them. */
	anisota: string | null;
	bluesky: string | null;
	at: number;
	/** When it was written, as the record has it, to keep when it is written again. */
	createdAt: string;
};

export type Db = {
	v: 1;
	messages: Message[];
	threads: Thread[];
	replies: Reply[];
	experiments: Experiment[];
	scores: Score[];
	answers: Answer[];
	/** Replies to the icebreaker answers still here, oldest first. */
	answerReplies: AnswerReply[];
	/** The questions members have added to the icebreakers, oldest first. */
	questions: Question[];
	polls: Poll[];
	comments: Comment[];
	/** The whiteboard's strokes, oldest first: the order they are drawn in, which is what an eraser goes by. */
	drawings: Drawing[];
	/** The whiteboard's notes, lowest first. */
	notes: Note[];
	/** Poems from Post Poetry, oldest first. */
	poems: Poem[];
	/** Reactions on chat lines, threads, replies, icebreaker answers and poems that are still here, oldest first. */
	reactions: Reaction[];
};
