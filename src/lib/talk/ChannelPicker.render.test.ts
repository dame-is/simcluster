import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChannelPicker from './ChannelPicker.svelte';
import { CHANNELS, channelHref, type ChannelId } from './channels.ts';

/** The button by the chat room's name on a phone, and the channels it opens, as drawn. */

const drawn = (current: ChannelId) => render(ChannelPicker, { props: { current } }).body;
/** What the button says, without its markup. */
const button = (body: string) =>
	(body.match(/<button[^>]*popovertarget.*?<\/button>/s)?.[0] ?? '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

describe('the way to the channels on a phone', () => {
	it('says what it opens in the room’s own channel, with nowhere else to go', () => {
		const body = drawn('chat');
		expect(button(body)).toBe('Channels');
		expect(body).not.toContain('Go to');
	});

	it('names another room’s channel, and has the way to that room', () => {
		const body = drawn('directory');
		expect(button(body)).toBe('Channel: Directory . Choose another');
		expect(body).toMatch(/<a[^>]*href="[^"]*\/directory"[^>]*>\s*Go to Directory/);
	});

	it('is one line beside the room’s name, and no heading of its own', () => {
		expect(drawn('listening')).not.toMatch(/<h[12]/);
		expect(button(drawn('listening'))).toContain('Listening .');
	});

	it('opens the list it names, which has every channel and marks the one open', () => {
		const body = drawn('polls');
		const [, target] = body.match(/<button[^>]*popovertarget="([^"]+)"/) ?? [];
		expect(target).toBeTruthy();
		expect(body).toMatch(new RegExp(`<div[^>]*id="${target}"[^>]*popover`));
		for (const id of CHANNELS) expect(body).toContain(`${channelHref(id)}"`);
		expect(body.match(/aria-current="page"/g)).toHaveLength(1);
	});
});
