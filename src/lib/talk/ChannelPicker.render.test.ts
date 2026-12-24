import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ChannelPicker from './ChannelPicker.svelte';
import { CHANNELS, channelHref, type ChannelId } from './channels.ts';

/** The chat room's name on a phone, and the channels it opens, as drawn. */

const drawn = (current: ChannelId) => render(ChannelPicker, { props: { current } }).body;
/** What the heading says, without its markup. */
const heading = (body: string) =>
	(body.match(/<h1.*?<\/h1>/s)?.[0] ?? '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

describe('the name of the chat room on a phone', () => {
	it('is the room by itself in its own channel, with nowhere else to go', () => {
		const body = drawn('chat');
		expect(heading(body)).toMatch(/^Chat \. Choose a channel/);
		expect(body).not.toContain('Go to');
	});

	it('says it is the chat in another room’s channel, and has the way to that room', () => {
		const body = drawn('directory');
		expect(heading(body)).toMatch(/^Chat Directory/);
		expect(body).toMatch(/<a[^>]*href="[^"]*\/directory"[^>]*>\s*Go to Directory/);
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
