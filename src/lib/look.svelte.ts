/**
 * Which look the site wears. A look is a set of values for the tokens in
 * src/app.css, chosen with `data-look` on <html>; the choice is kept in this
 * browser. src/app.html sets the attribute before the first paint, so a
 * reload does not flash the default.
 */

export const LOOKS = [
	{ id: 'plot', name: 'Plot', about: 'Graph paper: cool white, blue rules, bright rooms.' },
	{ id: 'ink', name: 'Ink', about: 'Black on white, hard edges, rooms as blocks of colour.' },
	{ id: 'night', name: 'Night', about: 'A graph on a dark ground, names set in dots.' }
] as const;

export type LookId = (typeof LOOKS)[number]['id'];

const KEY = 'simcluster:look';
const isLook = (v: unknown): v is LookId => LOOKS.some((look) => look.id === v);

function read(): LookId {
	if (typeof document === 'undefined') return 'plot';
	const set = document.documentElement.dataset.look;
	return isLook(set) ? set : 'plot';
}

class Look {
	id = $state<LookId>(read());

	set(id: LookId) {
		this.id = id;
		document.documentElement.dataset.look = id;
		try {
			localStorage.setItem(KEY, id);
		} catch {
			// The choice just won't be remembered.
		}
	}
}

export const look = new Look();
