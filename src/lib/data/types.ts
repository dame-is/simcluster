/**
 * What the rooms keep, as the rooms use it: plain records, so the rooms
 * never deal with atproto themselves. Only src/lib/data/store.svelte.ts
 * knows where they live (the group's rooms space).
 */

import type { ChannelId } from '#lib/talk/channels.ts';
import type { Reaction } from '#lib/talk/reactions.ts';

export type { Reaction, ReactionOn } from '#lib/talk/reactions.ts';

/** Whoever wrote something, as they were named when they wrote it. */
export type Author = { id: string; name: string };

/** The member using this browser. */
export type Me = Author;

/**
 * Why something stands in the rooms as a stub (src/lib/blocks): a block,
 * either way, said the same both ways so a stub never tells who blocked
 * whom; or a mute. Under a block, what was written is left out and the
 * author's name with it. Under a mute it is kept, behind a Show button.
 */
export type Veil = 'block' | 'mute';

/**
 * A line of chat, in the channel of the room it was said in
 * (src/lib/talk/channels.ts). `parent` is the line it replies to
 * (`repo/rkey`), in the same channel. A parent that is no longer kept
 * (deleted, taken down, or older than the lines kept) is still named, so
 * the reply can say what it answered.
 */
export type Message = {
	id: string;
	by: Author;
	text: string;
	at: number;
	channel: ChannelId;
	parent?: string;
	veil?: Veil;
};

/** A chat is the recent past: the newest lines kept in each channel, and the rooms let older ones go. */
export const CHAT_LINES = 400;

export type Thread = {
	id: string;
	title: string;
	body: string;
	by: Author;
	at: number;
	veil?: Veil;
};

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
	veil?: Veil;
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

/**
 * The ways to play Typing speed (src/lib/arcade/modes.ts). Scores are stored
 * under these ids, so they don't change.
 */
export const TYPING_MODES = ['sentences', 'words', 'passage', 'flawless'] as const;
export type TypingMode = (typeof TYPING_MODES)[number];

/** A score. `mode` is only for Typing speed, whose scores all have one. */
export type Score = {
	id: string;
	game: GameId;
	mode?: TypingMode;
	value: number;
	by: Author;
	at: number;
};

/**
 * An answer to an icebreaker. `prompt` is the question's id: one of the
 * site's own (src/lib/data/prompts.ts), or a question a member added, by
 * its id in the rooms (`repo/rkey`).
 */
export type Answer = { id: string; prompt: string; text: string; by: Author; at: number };

/**
 * A reply to an icebreaker answer. Kept as a reply (net.simcluster.reply)
 * that points at the answer, the way a comment points at its poll. As in
 * the forum, a reply can answer another reply under the same answer:
 * `parent` is that reply's id, or null for one that answers the answer.
 */
export type AnswerReply = {
	id: string;
	answer: string;
	parent: string | null;
	body: string;
	by: Author;
	at: number;
	veil?: Veil;
};

/**
 * A question a member added to the icebreakers' rotation. `by` is left out
 * when its author is hidden from the member looking (src/lib/blocks): the
 * question keeps its turn, without their name.
 */
export type Question = { id: string; text: string; by?: Author; at: number };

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
	veil?: Veil;
};

/** A comment on a poll. Kept as a reply (net.simcluster.reply) that points at the poll. */
export type Comment = {
	id: string;
	poll: string;
	body: string;
	by: Author;
	at: number;
	veil?: Veil;
};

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
	/** Reactions on chat lines, threads, replies and icebreaker answers that are still here, oldest first. */
	reactions: Reaction[];
};
