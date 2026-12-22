/**
 * Where the Lab was: a room for members' projects, which closed on 21
 * December 2026, once the redth.at room was there to post them in. A link
 * to it, from an old notification or a bookmark, goes there instead.
 */

import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = () => redirect(307, resolve('/redthat'));
