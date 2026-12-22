/**
 * Where the Lab was, a room for members' projects, which are posted in the
 * redth.at room now. A link to it, from an old notification or a bookmark,
 * goes there instead.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = () => redirect(307, resolve('/redthat'));
