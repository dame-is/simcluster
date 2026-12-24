/**
 * The Grain room's hold on the group's pool on grain.social: opened for a member
 * when they first go into the room, and closed when they sign out or stop
 * being a member. The space library loads only then.
 */

import { RoomSpace } from '#lib/atproto/room-space.svelte.ts';

export const photos = new RoomSpace(() => import('./space.svelte.ts').then((m) => m.PhotoSpace));
