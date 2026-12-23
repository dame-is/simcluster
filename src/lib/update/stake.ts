/**
 * What loading the page again would lose, asked before a new version of the
 * site is brought in without the person having asked for it (./version.ts).
 *
 * Much of what someone does here is kept in memory for as long as the tab is
 * open and nowhere else: a chat line they haven't sent, an answer, a poll,
 * the track that is playing. Going from page to page keeps all of that, and
 * loading a page from the server doesn't. So whatever keeps words that way
 * says so here, once (`keepsWords`), and every request that writes to
 * someone's server is counted while it is on its way (`countWrites`).
 *
 * The rest belongs to the page itself and would be lost by leaving it too: a
 * field with something in it, a dialog that is open, a video, a game, how far
 * down a panel someone has read. That is read off the page when it is asked
 * for (`pageInUse`).
 */

const words = new Set<() => boolean>();

/** Say where words are kept that haven't been sent and are saved nowhere. `any` is whether there are some now. */
export function keepsWords(any: () => boolean) {
	words.add(any);
}

/** Whether anything has been written and not sent that only this tab has. */
export const wordsKept = (): boolean => [...words].some((any) => any());

/** Whether any of these has something in it besides spaces. */
export function anyWords(texts: Iterable<string>): boolean {
	for (const text of texts) if (text.trim()) return true;
	return false;
}

let writing = 0;
const counted = new WeakSet<object>();

/** What signs a person's requests to their server: an OAuth session. */
type Signed = {
	fetchHandler(path: string, init?: RequestInit): Promise<Response>;
};

/** Count what this sign-in writes, while it is on its way. */
export function countWrites(session: Signed) {
	if (counted.has(session)) return;
	counted.add(session);
	const send = session.fetchHandler;
	session.fetchHandler = async function (path, init) {
		if (!init?.method || /^(get|head)$/i.test(init.method)) return send.call(this, path, init);
		writing++;
		try {
			return await send.call(this, path, init);
		} finally {
			writing--;
		}
	};
}

/** Whether something is on its way to someone's server, which loading a page would cut off. */
export const writesUnderway = (): boolean => writing > 0;

/** What is read of a field to tell whether someone has put something in it. */
type Field = { type: string; value: string };

/** Fields that hold no words of the person's own: what they are looking for is soon typed again. */
const NO_WORDS = /^(button|checkbox|color|hidden|image|radio|range|reset|search|submit)$/;

export const filled = ({ type, value }: Field): boolean => !NO_WORDS.test(type) && !!value.trim();

/** What is read of a box that scrolls to tell where in it someone is. */
type Box = Pick<Element, 'scrollTop' | 'scrollHeight' | 'clientHeight'>;

/** Close enough to an end of a box to be put there again by opening the page. */
const BY_THE_END = 40;

/**
 * Whether someone is part-way down a box inside the page: the reading panel
 * on About, a thread. The window's own scroll is put back once the page is
 * here again, but a box's isn't, so this is a place that would be lost. A box
 * at its foot doesn't count: that is where a chat opens.
 */
export const partWay = ({ scrollTop, scrollHeight, clientHeight }: Box): boolean =>
	scrollTop > BY_THE_END && scrollHeight - clientHeight - scrollTop > BY_THE_END;

/** A game being played, or a sign-in on its way back. */
const NOT_HERE = /^\/(arcade\/[^/]+|oauth(\/|$))/;

/** Whether this is a page nothing should come up over, or be loaded again under. */
export const leaveAlone = (path: string): boolean => NOT_HERE.test(path);

/** Whether the page itself has something on it that loading it again would lose. */
export function pageInUse(path: string): boolean {
	if (leaveAlone(path)) return true;
	// Someone in a page inside this one (a video's, say) sends no sign of it here but the focus.
	if (document.activeElement instanceof HTMLIFrameElement) return true;
	if (document.querySelector('dialog[open]')) return true;
	if ([...document.querySelectorAll('video, audio')].some((m) => !(m as HTMLMediaElement).paused))
		return true;
	if ([...document.querySelectorAll<HTMLInputElement>('input, textarea')].some(filled)) return true;
	return [...document.body.querySelectorAll('*')].some(partWay);
}
