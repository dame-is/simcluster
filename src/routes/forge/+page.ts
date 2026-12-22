/**
 * The Tangled room's old address, from when it was called the Forge. A link
 * to it, from a chat line or a bookmark, goes to the same thing in the room
 * now, down to the line of a file.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = ({ url }) => {
	// A load can't read the address's fragment, so it is taken from the window, when the window is on this address.
	const line = location.pathname === url.pathname ? location.hash : '';
	redirect(307, `${resolve('/tangled')}${url.search}${line}`);
};
