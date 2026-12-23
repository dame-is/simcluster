/**
 * The pictures chosen to go with the line being written in one channel
 * (./Channel.svelte), which ./PictureTray.svelte draws over its box. Each is
 * made ready as it is chosen (src/lib/bluesky/images.ts: drawn again, which
 * leaves behind what the file carried besides the picture, and small enough
 * to upload), and uploaded only when the line is sent. The chat keeps one of
 * these for each channel (./channels.svelte.ts), as it keeps what is half
 * written there. How many a line takes is in ./pictures.ts.
 */

import type { LocalPicture, Said } from '#lib/atproto/rooms.svelte.ts';
import { prepareImage } from '#lib/bluesky/images.ts';
import { LINE_PICTURES } from '#lib/data/types.ts';
import { roomFor } from './pictures.ts';

/** A picture chosen for a line: made ready, shown from memory, and what it shows in words. */
export type Chosen = {
	key: number;
	blob: Blob;
	width: number;
	height: number;
	/** An address for it in this tab's memory, for the tray to show it by. */
	preview: string;
	alt: string;
};

/** The words that go with them: what was in the box, and the line it replies to. */
export type Words = { text: string; parent: string | null };

let keys = 0;

export class Tray {
	chosen = $state.raw<readonly Chosen[]>([]);
	/** The content warnings chosen for them (src/lib/labels). */
	warnings = $state.raw<string[]>([]);
	/** How many are still being made ready. */
	reading = $state(0);
	/** Whether they are on their way to the member's server, with the line they go with. */
	sending = $state(false);
	/** Why one wasn't taken, or why they didn't send, in words. */
	problem = $state<string | null>(null);
	/**
	 * The words of a line whose pictures didn't upload, and the line it
	 * replied to, until the channel's box takes them back: the channel may not
	 * be on the screen when the upload fails.
	 */
	unsent = $state.raw<Words | null>(null);

	/**
	 * Whether anything is here that only this tab has: pictures chosen, being
	 * made ready or on their way, or the words of a line that didn't send.
	 * Loading the page again would lose it (src/lib/update/stake.ts).
	 */
	get holds(): boolean {
		return this.chosen.length > 0 || this.reading > 0 || this.sending || this.unsent !== null;
	}

	/** Take these files, as far as a line has room, and make each ready. */
	async add(files: readonly Blob[]) {
		if (!files.length || this.sending) return;
		const { taken, left } = roomFor(files, this.chosen.length + this.reading);
		this.problem = left;
		this.reading += taken.length;
		for (const file of taken) {
			try {
				const { blob, width, height } = await prepareImage(file);
				const preview = URL.createObjectURL(blob);
				this.chosen = [...this.chosen, { key: keys++, blob, width, height, preview, alt: '' }];
			} catch (e) {
				this.problem = e instanceof Error ? e.message : 'That picture couldn’t be read.';
			} finally {
				this.reading -= 1;
			}
		}
	}

	/** Say what one of them shows, for anyone who can't see it. */
	describe(picture: Chosen, alt: string) {
		this.chosen = this.chosen.map((p) => (p.key === picture.key ? { ...p, alt } : p));
	}

	/** Take one out. With the last goes the warning chosen for them. */
	drop(picture: Chosen) {
		if (this.sending) return;
		URL.revokeObjectURL(picture.preview);
		this.chosen = this.chosen.filter((p) => p.key !== picture.key);
		if (this.chosen.length) return;
		this.warnings = [];
		this.problem = null;
	}

	/** Let them all go: their line was sent, or whoever chose them has signed out. */
	clear() {
		for (const picture of this.chosen) URL.revokeObjectURL(picture.preview);
		this.chosen = [];
		this.warnings = [];
		this.problem = null;
		this.sending = false;
		this.unsent = null;
	}

	/**
	 * Send them with `words`, by `say` (the store's `sayWith`), which uploads
	 * each and then writes the line. They stay here, marked as on their way,
	 * until the line is written, and go then. If they don't upload they stay,
	 * with the reason, and the words are held for the box to take back.
	 */
	async send(
		words: Words,
		say: (pictures: LocalPicture[], warnings: string[], refused: () => void) => Promise<Said>
	) {
		if (this.sending || this.reading || !this.chosen.length) return;
		const pictures = this.chosen.map(({ blob, width, height, alt }) => ({
			blob,
			width,
			height,
			alt
		}));
		const warnings = [...this.warnings];
		this.sending = true;
		this.problem = null;
		let said: Said;
		try {
			said = await say(pictures, warnings, () => this.giveBack(pictures, warnings));
		} catch {
			said = { problem: 'The pictures didn’t send. Try again in a moment.' };
		}
		if ('id' in said) return this.clear();
		this.sending = false;
		this.problem = said.problem;
		this.unsent = words;
	}

	/**
	 * Put back the pictures of a line the member's server refused, ahead of
	 * any chosen since, as far as a line has room, with their warning unless
	 * another was chosen since.
	 */
	giveBack(pictures: readonly LocalPicture[], warnings: readonly string[]) {
		const back = pictures.map((picture) => ({
			...picture,
			key: keys++,
			preview: URL.createObjectURL(picture.blob)
		}));
		const all = [...back, ...this.chosen];
		for (const picture of all.slice(LINE_PICTURES)) URL.revokeObjectURL(picture.preview);
		this.chosen = all.slice(0, LINE_PICTURES);
		if (!this.warnings.length) this.warnings = [...warnings];
		this.problem = 'Your server refused that line, so its pictures are back here.';
	}
}
