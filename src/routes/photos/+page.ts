/**
 * The Grain room's old address, from when it was called Photos. A link to
 * it, from a chat line, a notification or a bookmark, goes to the same thing
 * in the room now: the list of albums, or the album the link names.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = ({ url }) => {
	redirect(307, `${resolve('/grain')}${url.search}`);
};
