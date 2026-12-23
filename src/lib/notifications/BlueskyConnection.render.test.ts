import { render } from 'svelte/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { account, type Posting } from '#lib/atproto/account.svelte.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import BlueskyConnection from './BlueskyConnection.svelte';
import { disconnected } from './disconnected.svelte.ts';
import { notifications, type BlueskyStatus } from './notifications.svelte.ts';

/** What the card in Settings says, and which buttons it has, as the connection stands. */

function drawn(status: BlueskyStatus, notifying: Posting, off = false) {
	notifications.bluesky = status;
	account.notifying = notifying;
	disconnected.set(off);
	const { body } = render(BlueskyConnection);
	const buttons = [...body.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(([, tag, words]) => ({
		says: words.replace(/<!--.*?-->/gs, '').trim(),
		disabled: /\sdisabled/.test(tag)
	}));
	return { body, buttons, says: buttons.map((button) => button.says) };
}

let full = false;
beforeAll(() => {
	vi.stubGlobal('localStorage', {
		getItem: () => null,
		setItem: () => {
			if (full) throw new Error('Full');
		},
		removeItem: () => {}
	});
	disconnected.use('did:plc:me');
	return () => vi.unstubAllGlobals();
});
afterEach(() => {
	full = false;
	drawn('off', 'unknown');
	notifications.blueskyError = null;
	settings.sync = 'local';
});

describe('the card for Bluesky notifications', () => {
	it('offers to disconnect them while they are connected', () => {
		const { body, says } = drawn('live', 'yes');
		expect(body).toContain('Connected.');
		expect(says).toEqual(['Disconnect']);
	});

	it('claims nothing until it is known whether they are allowed', () => {
		const { body, buttons } = drawn('loading', 'unknown');
		expect(body).not.toContain('Connected.');
		// Deaf but not off, or the focus would be lost where "Connect again" was just pressed.
		expect(body).toContain('aria-disabled="true"');
		expect(buttons).toEqual([{ says: 'Disconnect', disabled: false }]);
	});

	it('does not say they show until they have been read', () => {
		const { body, says } = drawn('loading', 'yes');
		expect(body).toContain('are being read');
		expect(body).not.toContain('show in the bell');
		expect(says).toEqual(['Disconnect']);
	});

	it('says when Bluesky did not answer, and can still disconnect them', () => {
		notifications.blueskyError = 'Bluesky did not answer.';
		const { body, buttons } = drawn('error', 'yes');
		expect(body).toContain('Bluesky did not answer.');
		expect(body).not.toContain('show in the bell');
		expect(buttons).toEqual([{ says: 'Disconnect', disabled: false }]);
	});

	it('offers to connect them again once disconnected, and says the sign-in could still read them', () => {
		const { body, says } = drawn('disconnected', 'yes', true);
		expect(says).toEqual(['Connect again']);
		expect(body).toContain('Signing in always asks to read them.');
		expect(drawn('live', 'yes').body).not.toContain('Signing in always asks');
	});

	it('says so when neither the browser nor the account would keep it', () => {
		expect(drawn('disconnected', 'yes', true).body).not.toContain('couldn’t keep that');
		full = true;
		expect(drawn('disconnected', 'yes', true).body).toContain('couldn’t keep that');
		settings.sync = 'synced';
		expect(drawn('disconnected', 'yes', true).body).not.toContain('couldn’t keep that');
	});

	it('says so to someone disconnected whose sign-in can’t read them, and not to someone who isn’t', () => {
		const off = drawn('ask', 'no', true);
		expect(off.body).toContain('Disconnected, and your sign-in doesn’t have the permission');
		expect(off.says).toEqual(['Allow at your server']);
		const never = drawn('ask', 'no');
		expect(never.body).not.toContain('Disconnected');
		expect(never.says).toEqual(['Allow at your server']);
	});
});
