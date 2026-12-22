import { expect, it } from 'vitest';
import { redthatUi } from './ui.svelte.ts';

it('forgets what was being written', () => {
	redthatUi.answer('c1');
	redthatUi.drafts.set('c1', 'half a thought');
	redthatUi.forget();
	expect(redthatUi.drafts.size).toBe(0);
	expect(redthatUi.answering).toBeNull();
});
