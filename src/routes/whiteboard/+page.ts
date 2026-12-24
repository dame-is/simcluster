/**
 * The Whiteboard's old address, from when it was a room on the floor. It
 * moved inside Create on 24 December 2026, and a link to where it was, from a
 * chat line or a bookmark, goes to where it is.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = ({ url }) => {
	redirect(307, `${resolve('/create/whiteboard')}${url.search}`);
};
