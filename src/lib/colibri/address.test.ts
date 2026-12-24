import { describe, expect, it } from 'vitest';
import { ROOMS } from '#lib/rooms.ts';
import { COLIBRI_ID, readChannel } from './address.ts';

const TYPE = 'social.colibri.beta.channel.text';
const CHANNEL = {
	space: `at:space/did:plc:test/${TYPE}/3mkey`,
	community: 'did:plc:test',
	key: '3mkey',
	page: `https://colibri.social/app/c/did:plc:test/${TYPE}/3mkey`
};

it('has an id in the Chat room’s address that no room has', () => {
	expect(ROOMS.map((room) => String(room.id))).not.toContain(COLIBRI_ID);
});

describe('readChannel', () => {
	it('reads a channel’s address in atproto, and its page’s on Colibri', () => {
		expect(readChannel(CHANNEL.space)).toEqual(CHANNEL);
		expect(readChannel(` ${CHANNEL.page} `)).toEqual(CHANNEL);
	});

	it('leaves off the message or thread a page’s address goes on to', () => {
		expect(readChannel(`${CHANNEL.page}/m/3mkmsg`)).toEqual(CHANNEL);
		expect(readChannel(`${CHANNEL.page}?a=b#c`)).toEqual(CHANNEL);
	});

	it('reads one whose DID is written encoded', () => {
		expect(readChannel(CHANNEL.page.replace('did:plc:test', 'did%3Aplc%3Atest'))).toEqual(CHANNEL);
	});

	it('is null for none, and for anything else', () => {
		for (const raw of [
			undefined,
			null,
			'',
			'  ',
			'https://colibri.social/app',
			'https://colibri.social/app/c/did:plc:test',
			`https://colibri.example/app/c/did:plc:test/${TYPE}/3mkey`,
			`at:space/did:plc:test/social.colibri.beta.channel.voice/3mkey`,
			`at:space/simcluster.net/${TYPE}/3mkey`,
			`at:space/did:plc:test/${TYPE}/`,
			`at:space/did:plc:test/${TYPE}/a b`,
			`https://colibri.social/app/c/%E0%A4%A/${TYPE}/3mkey`
		]) {
			expect(readChannel(raw), String(raw)).toBeNull();
		}
	});
});
