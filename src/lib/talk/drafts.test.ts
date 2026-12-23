import { expect, it } from 'vitest';
import { talk } from './channels.svelte.ts';

it('forgets what was half written, and the line it answers', () => {
	talk.keep('polls', 'half a thought');
	talk.keepReply('polls', 'did:plc:ada/1');
	talk.forget();
	expect(talk.draft('polls')).toBe('');
	expect(talk.replyingTo('polls')).toBeNull();
});

it('counts pictures waiting to go with a line as unsent, so a new version is not loaded over them', () => {
	talk.forget();
	expect(talk.unsent).toBe(false);
	talk.tray('polls').chosen = [
		{ key: 1, blob: new Blob(['a']), width: 4, height: 3, preview: 'blob:a', alt: '' }
	];
	expect(talk.unsent).toBe(true);
	talk.forget();
	expect(talk.unsent).toBe(false);
});
