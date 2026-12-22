/**
 * The redth.at room's hold on the group's redth.at community: opened for a
 * member when they first go into the room, and closed when they sign out or
 * stop being a member. The space library loads only then.
 */

import { RoomSpace } from '#lib/atproto/room-space.svelte.ts';

export const redthat = new RoomSpace(() => import('./space.svelte.ts').then((m) => m.RedthatSpace));
