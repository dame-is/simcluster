/**
 * What the picture of how close someone is (./Rings.svelte) is made from, for
 * whichever page shows it: the card on the Group page (./Closeness.svelte),
 * and the screen after signing in (./Newcomer.svelte). It reads the Map's
 * accounts, and which of them the person knows; rings.ts says where they go.
 */

import { untrack } from 'svelte';
import { account } from '#lib/atproto/account.svelte.ts';
import { loadGround, type Ground } from '#lib/directory/ground.ts';
import { communityColor, loadDirectory } from '#lib/directory/load.ts';
import type { Directory } from '#lib/directory/members.ts';
import { relations } from '#lib/relations/relations.svelte.ts';
import { CROWD, seatsOf, sideOf } from './rings.ts';

/** Called as a component is made, with how far from the middle the person is. Nothing is read while that is null. */
export function pictureFor(distance: () => number | null) {
	/** The Map's accounts: undefined while they are read, null when they can't be. */
	let map = $state.raw<{ directory: Directory; ground: Ground } | null>();
	$effect(() => {
		if (distance() === null || untrack(() => map)) return;
		Promise.all([loadDirectory(), loadGround()]).then(
			([directory, ground]) => (map = ground && { directory, ground }),
			() => (map = null)
		);
	});

	const members = $derived(map?.directory.members ?? []);
	const seats = $derived.by(() => {
		if (!map) return [];
		const { x, y } = map.ground;
		return seatsOf(
			members.map(({ index, tier }) => ({
				x: x[index],
				y: y[index],
				band: tier === 'simcluster' ? 0 : 1
			})),
			CROWD
		);
	});
	/** The person's own place in the saved list, or -1. */
	const own = $derived(members.findIndex((member) => member.did === account.did));
	const dots = $derived.by(() => {
		const directory = map?.directory;
		if (!directory) return [];
		// Their own dot is left out: they are there as themselves.
		return members
			.filter(({ index }) => index !== own)
			.map(({ index, tier, community }) => ({
				...seats[index],
				solid: tier === 'simcluster',
				color: communityColor(directory, community)
			}));
	});

	/*
	 * Which side they are on. Someone on the Map has a place there. For
	 * anyone else it is where the people they are mutuals with are, or with no
	 * mutuals there, those they follow or are followed by: read from Bluesky
	 * signed out, as the Directory reads it.
	 */
	$effect(() => {
		if (map && own < 0) relations.want(members.map((member) => member.did));
	});
	const standing = $derived(own < 0 ? members.map(({ did }) => relations.get(did)) : []);
	const mutual = $derived(
		sideOf(seats.filter((_, i) => standing[i]?.following && standing[i]?.followedBy))
	);
	const either = $derived(
		sideOf(seats.filter((_, i) => standing[i]?.following || standing[i]?.followedBy))
	);
	const arrived = $derived(
		map !== undefined &&
			standing.every((relation, i) => relation || relations.failed(members[i].did))
	);

	return {
		/** The crowd: none while the map is read, and when it can't be. */
		get dots() {
			return dots;
		},
		/** Which way from the middle they are, as an angle; null when it isn't known. */
		get side() {
			return own >= 0 ? sideOf([seats[own]]) : (mutual ?? either);
		},
		/** Whether the side has been looked for, so they can come in. */
		get arrived() {
			return arrived;
		},
		/** Whose side it is, in a word, for someone who has no place of their own on the Map. */
		get leaning() {
			if (own >= 0 || !arrived || either === null) return null;
			return mutual === null ? 'follows and followers' : 'mutuals';
		},
		/** Whether they are on the saved list themselves. */
		get listed() {
			return own >= 0;
		},
		/** How many accounts the saved list has, and the day it was saved; null until it is read. */
		get saved() {
			return map ? { count: members.length, on: map.directory.gathered } : null;
		}
	};
}

export type Picture = ReturnType<typeof pictureFor>;
