/**
 * The Whiteboard's old address, from when it was the whole room. The room
 * became Create on 24 December 2026, with the board as one of the things in
 * it, and a link to where the board was, from a chat line, a bookmark or a
 * notification, goes to where it is.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = ({ url }) => {
	redirect(307, `${resolve('/create/whiteboard')}${url.search}`);
};
