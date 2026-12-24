import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import EmojiButton from './EmojiButton.svelte';
import EmojiPicker, { type EmojiTarget } from './EmojiPicker.svelte';

/** The button beside the chat's box, and the picker it opens, as drawn. */

const nothing = () => {};
/** Drawing asks nothing of the button a picker hangs from. */
const target: EmojiTarget = { anchor: {} as HTMLElement, what: 'for your message' };
const picker = (props: { stay?: boolean; pressed?: (emoji: string) => boolean }) =>
	render(EmojiPicker, {
		props: { id: 'p', title: 'Pick an emoji', target, onpick: nothing, onclose: nothing, ...props }
	}).body;

describe('the button beside the box', () => {
	const { body } = render(EmojiButton, { props: { field: undefined, onpick: nothing } });

	it('says what it does, and does not send the message', () => {
		const [button] = body.match(/<button[^>]*aria-haspopup="dialog".*?<\/button>/s) ?? [''];
		expect(button).toContain('type="button"');
		expect(button).toContain('aria-expanded="false"');
		expect(button).toContain('Pick an emoji for your message');
	});

	it('asks for a picker that stays', () => {
		expect(body).toMatch(/<div[^>]*data-stay="true"[^>]*role="dialog"/);
	});
});

describe('the picker', () => {
	it('is marked to stay only when it is asked to, for how it hangs on a phone', () => {
		expect(picker({})).not.toContain('data-stay');
		expect(picker({ stay: true })).toContain('data-stay="true"');
	});

	it('draws emoji as on or off only where picking one puts it on or takes it off', () => {
		expect(picker({ stay: true })).toContain('👍');
		expect(picker({ stay: true })).not.toContain('aria-pressed');
		const reacting = picker({ pressed: (emoji) => emoji === '👍' });
		expect(reacting).toMatch(/aria-pressed="true"[^>]*>\s*👍/);
		expect(reacting).toMatch(/aria-pressed="false"[^>]*>\s*🔥/);
	});
});
