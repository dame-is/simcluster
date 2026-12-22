import { expect, it } from 'vitest';
import { talk } from './channels.svelte.ts';

it('forgets what was half written, and the line it answers', () => {
	talk.keep('polls', 'half a thought');
	talk.keepReply('polls', 'did:plc:ada/1');
	talk.forget();
	expect(talk.draft('polls')).toBe('');
	expect(talk.replyingTo('polls')).toBeNull();
});
