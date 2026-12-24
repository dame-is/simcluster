<script lang="ts">
	import { building } from '#lib/atproto/access.svelte.ts';
	import { isClosed, roomById } from '#lib/rooms.ts';
	import Switch from '#lib/ui/Switch.svelte';
	import {
		ABOUT_YOU,
		digestOf,
		gathered,
		NEWS_ROOMS,
		personal,
		spread,
		withDigest,
		type Digest,
		type Kind
	} from './config.ts';

	/**
	 * What someone is told of, a tick each: about them, for everyone, and
	 * everything in a room, with reports from members for whoever may read
	 * those. And how often they have a digest. Settings draws
	 * one for notifications on this device (./PushSettings.svelte) and one for
	 * Bluesky messages (src/lib/dm/MessageSettings.svelte).
	 */

	type Props = {
		kinds: readonly Kind[];
		/** Whether Bluesky's own notifications can be chosen: not by Bluesky message. */
		bluesky?: boolean;
		member: boolean;
		/** Whether they may read what members report: an admin or moderator. */
		moderator?: boolean;
		/** Whether what is about one person can be chosen, which needs them signed in. */
		signedIn: boolean;
		busy: boolean;
		/** How often everything in a room is told of, where that isn't as often as the rest. */
		roomsOften?: string;
		choose: (kinds: Kind[]) => Promise<unknown>;
	};
	let {
		kinds,
		bluesky = false,
		member,
		moderator = false,
		signedIn,
		busy,
		roomsOften,
		choose
	}: Props = $props();

	const uid = $props.id();
	const on = $derived(new Set<Kind>(spread(kinds)));
	const rooms = NEWS_ROOMS.flatMap((id) => {
		const room = roomById(id);
		return room && !isClosed(room) && !building(room)
			? [{ kind: `room:${id}` as const, room }]
			: [];
	});
	const about = $derived<Kind[]>([
		...(member ? ABOUT_YOU : []),
		...(bluesky ? (['bluesky'] as const) : [])
	]);

	const NAMES: Partial<Record<Kind, string>> = {
		mentions: 'Mentions and calls to the chat',
		replies: 'Replies to you',
		comments: 'Comments on your polls',
		reports: 'Reports from members',
		bluesky: 'Bluesky: replies, mentions, quotes and follows from the cluster',
		announcements: 'Announcements'
	};

	const HOW_OFTEN: readonly { id: Digest | 'off'; name: string }[] = [
		{ id: 'off', name: 'Off' },
		{ id: 'digest:daily', name: 'Daily' },
		{ id: 'digest:weekly', name: 'Weekly' }
	];
</script>

{#snippet tick(kind: Kind, name: string)}
	<label>
		<input
			type="checkbox"
			checked={on.has(kind)}
			disabled={busy || (personal(kind) && !signedIn)}
			onchange={async (event) => {
				const box = event.currentTarget;
				await choose(gathered(box.checked ? [...on, kind] : [...on].filter((k) => k !== kind)));
				// Not kept (refused, or off to their server to allow it): show what is.
				box.checked = on.has(kind);
			}}
		/>
		<span>{name}</span>
	</label>
{/snippet}

<div class="kinds">
	{#if about.length}
		<fieldset>
			<legend class="small muted">About you{signedIn ? '' : ' (sign in to choose)'}</legend>
			{#each about as kind (kind)}{@render tick(kind, NAMES[kind]!)}{/each}
		</fieldset>
	{/if}
	{#if moderator}
		<fieldset>
			<legend class="small muted">For the group’s admins and moderators</legend>
			{@render tick('reports', NAMES.reports!)}
		</fieldset>
	{/if}
	<fieldset>
		<legend class="small muted">For everyone</legend>
		{@render tick('announcements', NAMES.announcements!)}
	</fieldset>
	{#if member}
		<fieldset class="rooms">
			<legend class="small muted">Everything in a room{roomsOften ? `, ${roomsOften}` : ''}</legend>
			{#each rooms as { kind, room } (kind)}{@render tick(kind, room.name)}{/each}
		</fieldset>
		<div class="digest">
			<span class="small muted" id="{uid}-digest">A digest of what you’ve missed</span>
			<Switch
				options={HOW_OFTEN}
				value={digestOf(kinds) ?? 'off'}
				pick={(id) => void choose(withDigest(kinds, id === 'off' ? null : id))}
				labelledby="{uid}-digest"
				disabled={busy || !signedIn}
			/>
		</div>
	{/if}
</div>

<style>
	.kinds {
		display: grid;
		gap: 14px;
	}

	fieldset {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: 6px;
		padding: 0;
	}

	label {
		display: flex;
		gap: 10px;
		align-items: baseline;
	}

	input {
		accent-color: var(--text-accent);
	}

	.digest {
		display: grid;
		justify-items: start;
		gap: 6px;
	}

	.rooms {
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
	}

	.rooms legend {
		grid-column: 1 / -1;
	}
</style>
