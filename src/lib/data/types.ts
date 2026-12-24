/**
 * What the rooms keep, as the rooms use it: plain records, so the rooms
 * never deal with atproto themselves. Only src/lib/data/store.svelte.ts
 * knows where they live (the group's rooms space).
 */

import type { Tape } from '#lib/create/tape.ts';
import type { ChannelId } from '#lib/talk/channels.ts';
import type { Reaction } from '#lib/talk/reactions.ts';

export type { Reaction, ReactionOn } from '#lib/talk/reactions.ts';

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
 * A picture with a line of chat. The picture itself is kept by whoever
 * posted it, where only the group's members can fetch it, so it is named by
 * whose it is and its CID, and shown from memory once fetched
 * (src/lib/atproto/pictures.svelte.ts).
 */
export type LinePicture = {
	/** Whose it is: the line's writer. */
	repo: string;
	/** The picture itself: its CID, which the rooms hand it back by, and its type. */
	blob: string;
	mime: string;
	/** What it shows, in words; empty when its writer gave none. */
	alt: string;
	width: number;
	height: number;
};

/** The most pictures a line of chat can carry. */
export const LINE_PICTURES = 4;

/**
 * `parent` is the line it replies to, in the same channel. One that is no
 * longer kept (deleted, taken down, or older than the lines kept) is still
 * named, so the reply can say what it answered.
 *
 * `pictures` go with the line, and a line can be pictures alone, with `text`
 * empty. `warnings` are the content warnings its writer put on them
 * (src/lib/labels). Both are left out of a line that has none.
 */
export type Message = {
	id: string;
	by: Author;
	text: string;
	at: number;
	channel: ChannelId;
	parent?: string;
	pictures?: LinePicture[];
	warnings?: string[];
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
 * `parent` is the reply it answers, or null when it answers the thread
 * itself. A parent that is no longer there is still named, so the replies
 * under it keep their place.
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

export type GameId = 'circle' | 'reaction' | 'seconds' | 'numbers' | 'targets' | 'typing';

/**
 * The ways to play Typing speed (src/lib/arcade/modes.ts). Scores are stored
 * under these ids, so they don't change.
 */
export const TYPING_MODES = ['sentences', 'words', 'passage', 'flawless'] as const;
export type TypingMode = (typeof TYPING_MODES)[number];

export type Score = {
	id: string;
	game: GameId;
	mode?: TypingMode;
	value: number;
	by: Author;
	at: number;
};

/**
 * `prompt` is the question's id: one of the site's own (./prompts.ts), or a
 * question a member added, by its id in the rooms (`repo/rkey`).
 */
export type Answer = { id: string; prompt: string; text: string; by: Author; at: number };

/**
 * Kept as a reply (net.simcluster.reply) that points at the answer. `parent`
 * is the reply under the same answer that it answers, or null.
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
 * `by` is left out when its author is hidden from the member looking
 * (src/lib/blocks): the question keeps its turn, without their name.
 */
export type Question = { id: string; text: string; by?: Author; at: number };

export type PollResults = 'voters' | 'everyone';

/** `ranked` answers are counted by instant runoff. */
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
	 * names answers by their place in `options`, in order of preference in a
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
 * it in the palette they chose (src/palettes.css).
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

/** A tape on the group's shelf, in Create's Music (src/lib/create/group.ts). */
export type ShelfTape = {
	id: string;
	by: Author;
	/** When it was put up, and when whoever put it up last changed it. */
	at: number;
	changed: number;
	/** The music, checked and ready for the board. Its own id is its record's key. */
	tape: Tape;
	/** The tape on the shelf it says it was made from, by that one's id. It may not be there any more. */
	from: string | null;
};

export type Db = {
	v: 1;
	messages: Message[];
	threads: Thread[];
	replies: Reply[];
	scores: Score[];
	answers: Answer[];
	answerReplies: AnswerReply[];
	questions: Question[];
	polls: Poll[];
	comments: Comment[];
	/** The whiteboard's strokes, oldest first: the order they are drawn in, which is what an eraser goes by. */
	drawings: Drawing[];
	/** The whiteboard's notes, lowest first. */
	notes: Note[];
	/** The group's shelf of tapes, the one put up last first. */
	tapes: ShelfTape[];
	reactions: Reaction[];
};
