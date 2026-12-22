import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Setting from '#lib/settings/Setting.svelte';
import Switch from './Switch.svelte';

const OPTIONS = [
	{ id: 'watch', name: 'Watch' },
	{ id: 'count', name: 'Count only' },
	{ id: 'mute', name: 'Mute' }
] as const;

describe('Switch', () => {
	it('is a named group of buttons, with the one chosen pressed and no other', () => {
		const { body } = render(Switch, {
			props: { options: OPTIONS, value: 'count', pick: () => {}, label: 'Chat' }
		});
		expect(body).toMatch(/<div[^>]*role="group"[^>]*aria-label="Chat"/);
		const buttons = body.match(/<button[^>]*>[^<]*(?:<!--.*?-->)*[^<]*<\/button>/gs) ?? [];
		expect(buttons).toHaveLength(3);
		expect(buttons.map((button) => /aria-pressed="true"/.test(button))).toEqual([
			false,
			true,
			false
		]);
		for (const button of buttons) expect(button).toContain('type="button"');
	});

	it('can take its name from a heading instead', () => {
		const { body } = render(Switch, {
			props: { options: OPTIONS, value: 'watch', pick: () => {}, labelledby: 'each-room' }
		});
		expect(body).toContain('aria-labelledby="each-room"');
		expect(body).not.toContain('aria-label=');
	});
});

describe('Setting', () => {
	it('is a section named by its heading', () => {
		const { body } = render(Setting, { props: { name: 'Minimap', id: 'minimap' } });
		const named = body.match(/<section[^>]*aria-labelledby="([^"]+)"/)?.[1];
		expect(named).toBeTruthy();
		expect(body).toMatch(new RegExp(`<h2 id="${named}"[^>]*>Minimap</h2>`));
		expect(body).toMatch(/<section[^>]*id="minimap"/);
		expect(body).not.toContain('This browser');
	});

	it('wears a tag when it is kept in this browser only', () => {
		const { body } = render(Setting, { props: { name: 'Dock', device: true } });
		expect(body).toMatch(/<span class="pill[^"]*">This browser<\/span>/);
	});
});
