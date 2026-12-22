import { describe, expect, it } from 'vitest';
import { relayMessage } from '../../../consumer/lib/push/messages.ts';
import { SITE_NAME } from '#lib/site.ts';
import { pokedTitle, pokeTag, unseen } from './attention.ts';
import { POKE_PATH } from './poke.ts';

const ADA = 'did:plc:ada';

describe('unseen', () => {
	const doc = (visibilityState: string, focus: boolean) => ({
		visibilityState,
		hasFocus: () => focus
	});

	it('is a tab out of sight, or one whose window is not in front', () => {
		expect(unseen(doc('hidden', false))).toBe(true);
		expect(unseen(doc('visible', false))).toBe(true);
		expect(unseen(doc('visible', true))).toBe(false);
	});
});

describe('what a poke says to someone not looking', () => {
	it('puts it at the start of the tab’s title, where a narrow tab still shows it', () => {
		expect(pokedTitle('Ada poked you')).toBe(`👉 Ada poked you · ${SITE_NAME}`);
	});

	it('wears the tag the consumer gives its push of the same poke, so the two are one', () => {
		const pushed = relayMessage(
			{
				to: 'did:plc:me',
				ref: `${ADA}/3lxyzabcdefgh`,
				why: 'poke',
				room: 'floor',
				path: POKE_PATH
			},
			'ada.example',
			0
		);
		expect(pushed?.tag).toBe(pokeTag(ADA));
		expect(pushed?.url).toBe(POKE_PATH);
	});
});
