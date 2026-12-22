import { expect, it } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { actions } from './actions.svelte.ts';
import { posts } from './posts.svelte.ts';

it('leaves liking off while any post shows as anyone sees it', () => {
	account.status = 'in';
	account.session = {} as NonNullable<typeof account.session>;
	expect(actions.standing).toBe('ok');
	posts.borrowed.add('at://did:plc:ada/app.bsky.feed.post/1');
	expect(actions.standing).toBe('silent');
	expect(actions.again).toMatch(/isn’t answering/);
	posts.borrowed.clear();
	expect(actions.standing).toBe('ok');
});
