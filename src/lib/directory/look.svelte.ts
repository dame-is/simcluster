/**
 * Which of the small cards the directory draws. This is a choice still
 * being made: there are a few drawings to compare, and a picker under the
 * directory's tools switches between them. Once one is picked the others,
 * this file and the picker go.
 *
 * `?card=stub` in the address opens the page with that one, and the choice
 * is remembered in the browser.
 */

export const LOOKS = [
	{ id: 'strip', name: 'Strip' },
	{ id: 'stub', name: 'Stub' },
	{ id: 'badge', name: 'Badge' },
	{ id: 'seal', name: 'Seal' }
] as const;

export type Look = (typeof LOOKS)[number]['id'];

const KEY = 'simcluster:card';
const known = (value: string | null): value is Look => LOOKS.some((look) => look.id === value);

function first(): Look {
	try {
		const asked = new URLSearchParams(location.search).get('card');
		if (known(asked)) return asked;
		const kept = localStorage.getItem(KEY);
		if (known(kept)) return kept;
	} catch {
		// No address or no storage (a test, a private window): the default.
	}
	return 'badge';
}

class CardLook {
	current = $state<Look>(first());

	set(look: Look) {
		this.current = look;
		try {
			localStorage.setItem(KEY, look);
		} catch {
			// Not remembered, then.
		}
	}
}

export const cardLook = new CardLook();
