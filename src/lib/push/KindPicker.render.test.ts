import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import KindPicker from './KindPicker.svelte';
import type { Kind } from './config.ts';

function drawn(
	props: Partial<{
		kinds: Kind[];
		member: boolean;
		moderator: boolean;
		signedIn: boolean;
		bluesky: true;
	}>
) {
	return render(KindPicker, {
		props: {
			kinds: [],
			member: true,
			signedIn: true,
			busy: false,
			choose: async () => {},
			...props
		}
	}).body;
}

/** The ticks as drawn: the words of each, and whether it is on or can't be pressed. */
function ticks(props: Parameters<typeof drawn>[0]) {
	return [...drawn(props).matchAll(/<input([^>]*)>.*?<span[^>]*>(.*?)<\/span>/gs)].map(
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

	it('has reports for an admin or moderator only, apart from what is about them', () => {
		const all = { kinds: ['rooms', 'announcements'] as Kind[] };
		expect(named(ticks(all))).not.toContain('Reports from members');
		const reports = ticks({ ...all, moderator: true }).find(
			(t) => t.name === 'Reports from members'
		);
		expect(reports).toMatchObject({ on: false, shut: false });
		const asked = ticks({ kinds: ['reports'], moderator: true });
		expect(named(asked.filter((t) => t.on))).toEqual(['Reports from members']);
	});

	it('has a digest off, daily or weekly, for a member', () => {
		const pressed = (props: Parameters<typeof drawn>[0]) =>
			/<button[^>]*aria-pressed="true"[^>]*>\s*(?:<!--.*?-->)*(\w+)/s.exec(drawn(props))?.[1];
		expect(pressed({ kinds: ['mentions'] })).toBe('Off');
		expect(pressed({ kinds: ['mentions', 'digest:weekly'] })).toBe('Weekly');
		expect(pressed({ kinds: ['digest:daily'] })).toBe('Daily');
		expect(pressed({ member: false })).toBeUndefined();
	});

	it('offers someone outside the group nothing about its rooms', () => {
		expect(named(ticks({ member: false }))).toEqual(['Announcements']);
		const device = ticks({ member: false, signedIn: false, bluesky: true });
		expect(device.map((t) => t.shut)).toEqual([true, false]);
	});
});
