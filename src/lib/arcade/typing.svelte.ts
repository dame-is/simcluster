import type { TypingMode } from '#lib/data/types.ts';

/**
 * Which way of playing Typing speed is picked (modes.ts), kept while the tab
 * is open, so leaving the game and coming back finds it as it was. The
 * arithmetic is in typing.ts.
 */
class Picked {
	mode = $state<TypingMode>('sentences');
}

export const picked = new Picked();
