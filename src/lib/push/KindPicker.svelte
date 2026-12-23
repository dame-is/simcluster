<script lang="ts">
	import { building } from '#lib/atproto/access.svelte.ts';
	import { isClosed, roomById } from '#lib/rooms.ts';
	import { ABOUT_YOU, gathered, NEWS_ROOMS, personal, spread, type Kind } from './config.ts';

	/**
	 * What someone is told of, a tick each: about them, for everyone, and
	 * everything in a room. Settings draws one for notifications on this device
	 * (./PushSettings.svelte) and one for Bluesky messages
	 * (src/lib/dm/MessageSettings.svelte).
	 */

	type Props = {
		kinds: readonly Kind[];
		/** Whether Bluesky's own notifications can be chosen: not by Bluesky message. */
		bluesky?: boolean;
		member: boolean;
		/** Whether what is about one person can be chosen, which needs them signed in. */
		signedIn: boolean;
		busy: boolean;
		choose: (kinds: Kind[]) => Promise<unknown>;
	};
	let { kinds, bluesky = false, member, signedIn, busy, choose }: Props = $props();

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
		bluesky: 'Bluesky: replies, mentions, quotes and follows from the cluster',
		announcements: 'Announcements'
	};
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
	<fieldset>
		<legend class="small muted">For everyone</legend>
		{@render tick('announcements', NAMES.announcements!)}
	</fieldset>
	{#if member}
		<fieldset class="rooms">
			<legend class="small muted">Everything in a room, once an hour at most</legend>
			{#each rooms as { kind, room } (kind)}{@render tick(kind, room.name)}{/each}
		</fieldset>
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

	.rooms {
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
	}

	.rooms legend {
		grid-column: 1 / -1;
	}
</style>
