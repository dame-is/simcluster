import { describe, expect, it } from 'vitest';
import { panelPicked, panelToggled, type PanelWhy } from './phonePanel.ts';

describe('panelToggled', () => {
	it('brings a shut panel up as asked for', () => {
		expect(panelToggled(null)).toBe('asked');
	});

	it('shuts the panel whatever brought it up', () => {
		expect(panelToggled('asked')).toBeNull();
		expect(panelToggled('picked')).toBeNull();
	});
});

describe('panelPicked', () => {
	it('brings a shut panel up for a pick, and keeps why an open one is up', () => {
		expect(panelPicked(null, true)).toBe('picked');
		expect(panelPicked('asked', true)).toBe('asked');
		expect(panelPicked('picked', true)).toBe('picked');
	});

	it('puts away a panel the pick brought up once the pick is dropped', () => {
		expect(panelPicked('picked', false)).toBeNull();
	});

	it('leaves a panel that was asked for, and a shut one, as they are', () => {
		expect(panelPicked('asked', false)).toBe('asked');
		expect(panelPicked(null, false)).toBeNull();
	});

	it('follows a visit: shut, a pick, shut by hand, another pick, dropped', () => {
		let why: PanelWhy = null;
		why = panelPicked(why, true); // an account is tapped
		expect(why).toBe('picked');
		why = panelToggled(why); // the Panel button puts it away
		expect(why).toBeNull();
		why = panelPicked(why, true); // another account is tapped
		expect(why).toBe('picked');
		why = panelPicked(why, false); // and let go
		expect(why).toBeNull();
	});
});
