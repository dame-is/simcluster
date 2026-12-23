import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import KindPicker from './KindPicker.svelte';
import type { Kind } from './config.ts';

/** The ticks as drawn: the words of each, and whether it is on or can't be pressed. */
function ticks(
	props: Partial<{ kinds: Kind[]; member: boolean; signedIn: boolean; bluesky: true }>
) {
	const { body } = render(KindPicker, {
		props: {
			kinds: [],
			member: true,
			signedIn: true,
			busy: false,
			choose: async () => {},
			...props
		}
	});
	return [...body.matchAll(/<input([^>]*)>.*?<span[^>]*>(.*?)<\/span>/gs)].map(
		([, attrs, name]) => ({
			name: name.replace(/<!--.*?-->/g, ''),
			on: /\bchecked/.test(attrs),
			shut: /\bdisabled/.test(attrs)
		})
	);
}
const named = (list: ReturnType<typeof ticks>) => list.map((t) => t.name);

describe('choosing what to be told of', () => {
	it('ticks each thing about them for someone who has them all', () => {
		const list = ticks({ kinds: ['rooms', 'room:polls'] });
		expect(named(list.filter((t) => t.on))).toEqual([
			'Mentions and calls to the chat',
			'Replies to you',
			'Comments on your polls',
			'Polls'
		]);
		expect(named(list)).toContain('Announcements');
		expect(named(list).some((name) => name.startsWith('Bluesky'))).toBe(false);
	});

	it('offers someone outside the group nothing about its rooms', () => {
		expect(named(ticks({ member: false }))).toEqual(['Announcements']);
		const device = ticks({ member: false, signedIn: false, bluesky: true });
		expect(device.map((t) => t.shut)).toEqual([true, false]);
	});
});
