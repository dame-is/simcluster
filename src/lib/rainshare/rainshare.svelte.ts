/**
 * The Rainshare room's hold on the group's board space: opened for a member
 * when they first go into the room, and closed when they sign out or stop
 * being a member. The space library and Rainshare's kit load only then.
 */

import { RoomSpace } from '#lib/atproto/room-space.svelte.ts';

export const rainshare = new RoomSpace(() =>
	import('./space.svelte.ts').then((m) => m.RainshareSpace)
);
