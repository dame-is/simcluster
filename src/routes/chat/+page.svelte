<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { COLIBRI } from '#lib/atproto/config.ts';
	import { COLIBRI_ID } from '#lib/colibri/address.ts';
	import ColibriChannel from '#lib/colibri/ColibriChannel.svelte';
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { roomById } from '#lib/rooms.ts';
	import PresencePop from '#lib/settings/PresencePop.svelte';
	import Channel from '#lib/talk/Channel.svelte';
	import ChannelList, { bones as channelBones } from '#lib/talk/ChannelList.svelte';
	import ChannelPicker from '#lib/talk/ChannelPicker.svelte';
	import { channelInSearch, MAIN, roomOf } from '#lib/talk/channels.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * The chat room: every room's channel (src/lib/talk/channels.ts), one at
	 * a time, with the list of them to switch between: beside the log, or on a
	 * phone opened from a button by the room's name (src/lib/talk/ChannelPicker.svelte).
	 * The log itself, with its pins and its box, is src/lib/talk/Channel.svelte.
	 *
	 * The channel open is in the address (`?channel=polls`), so it can be
	 * linked to: notifications and the back room link to a line's channel.
	 *
	 * A build can be given a channel of Colibri's to show beside them, which
	 * is being tried out (src/lib/colibri/ColibriChannel.svelte).
	 */

	const room = roomById('chat')!;
	const channel = $derived(channelInSearch(page.url.searchParams));
	const onColibri = $derived(!!COLIBRI && page.url.searchParams.get('channel') === COLIBRI_ID);
	const current = $derived(onColibri ? COLIBRI_ID : channel);
	const other = $derived(channel === MAIN ? null : roomOf(channel));
	const here = $derived(presence.in('chat'));
	const there = $derived(other ? presence.in(other.id).length : 0);

	// The bones of a chat: for each speaker a name's width in pixels, then how much of the line each thing said fills.
	const SAID = [
		[92, 58],
		[64, 34, 72],
		[118, 46],
		[76, 82, 40],
		[92, 28]
	];
</script>

<RoomShell
	{room}
	title={onColibri ? `Colibri · ${room.name}` : other ? `${other.name} · ${room.name}` : room.name}
	fill={6}
>
	{#snippet beside()}<ChannelPicker {current} />{/snippet}

	{#snippet bones()}
		<div class="chat">
			<div class="card log">
				<div class="bone-lines">
					{#each SAID as [name, ...said], i (i)}
						<div class="bone-line">
							<i class="bone" data-shape="disc" style:--bone-s="30px"></i>
							<div>
								<i class="bone" style:--bone-w="{name}px"></i>
								{#each said as w, j (j)}
									<i class="bone" style:--bone-w="{w}%"></i>
								{/each}
							</div>
						</div>
					{/each}
				</div>
				<div class="bone-compose">
					<i class="bone" data-shape="block"></i>
					<p class="small keys"><i class="bone" style:--bone-w="19em"></i></p>
				</div>
			</div>
			<div class="list">{@render channelBones()}</div>
		</div>
	{/snippet}

	<div class="chat">
		<div class="card log">
			{#if onColibri}
				<ColibriChannel />
			{:else}
				{#key channel}
					<Channel
						{channel}
						place="chat"
						head={other && !display.phone ? channelHead : undefined}
					/>
				{/key}
			{/if}
		</div>

		<div class="list">
			<ChannelList {current} />
		</div>

		<aside class="who" aria-label="Here now">
			<h3>Here now</h3>
			<ul>
				<!-- Someone who comes in opens their own row, and it closes behind someone who leaves, so
				     the rows under them and the note under the list move with it. Nobody changes places in
				     this list, so its rows are not moved about. -->
				{#each here as person (person.key)}
					<li in:fold out:fold>
						{#if person.you}
							<!-- Your own row opens your status and who sees where you are. -->
							<PresencePop class="mine">
								<Disc {person} size={26} badge={false} />
								<PersonName {person} class="name" />
								<span class="pill">{person.hidden ? 'you, hidden' : 'you'}</span>
							</PresencePop>
						{:else}
							<PeekButton class="them" did={person.did} name={nameOf(person)}>
								<Disc {person} size={26} badge={false} />
								<PersonName {person} />
							</PeekButton>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="small muted">Members who have the site open, by where they last were.</p>
		</aside>
	</div>
</RoomShell>

<!-- Over another room's channel in a wide window: whose it is, who is in that room, and the way there. A phone has these in what the button by the room's name opens. -->
{#snippet channelHead()}
	{#if other}
		<div class="channel-head">
			<i class="swatch" aria-hidden="true"></i>
			<h2 class="channel-name">{other.name}</h2>
			{#if there}
				<span class="small muted there">{there} in the room</span>
			{/if}
			<a class="btn go" data-kind="quiet" data-size="small" href={resolve(other.path)}>
				Go to {other.name}
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path
						d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
					/>
				</svg>
			</a>
		</div>
	{/if}
{/snippet}

<style>
	.chat {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 7);
		grid-template-rows: auto 1fr;
		grid-template-areas:
			'log list'
			'log who';
		gap: var(--cell);
		align-items: start;
	}

	.log {
		grid-area: log;
		/* What is left of the window under the site's bar, the room's name and the space round the card. */
		height: calc(var(--window-h) - var(--bar-h) - var(--cell) * 5);
		min-height: calc(var(--cell) * 8);
		overflow: hidden;
	}

	.list {
		grid-area: list;
		min-width: 0;
	}

	.channel-head {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 10px 6px 16px;
		border-bottom: 1px solid var(--border-subtle);
	}

	.channel-head .swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.channel-name {
		min-width: 0;
		overflow: hidden;
		font-size: 1rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.there {
		white-space: nowrap;
	}

	.go {
		margin-left: auto;
	}

	.who {
		grid-area: who;
		display: grid;
		gap: 12px;
	}

	.who ul {
		display: grid;
		gap: 8px;
	}

	.who li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}

	.who li :global(.mine),
	.who li :global(.them) {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 10px;
		min-width: 0;
		margin: -4px;
		padding: 4px;
		border-radius: var(--radius-control);
	}

	.who li :global(.mine:hover),
	.who li :global(.them:hover) {
		background: var(--bg-secondary);
	}

	.who li :global(.name),
	.who li :global(.them .named) {
		flex: 1;
	}

	.bone-lines {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-height: 0;
		padding: 16px 20px;
		overflow: hidden;
	}

	.bone-line {
		display: grid;
		grid-template-columns: 30px minmax(0, 1fr);
		gap: 12px;
		padding-top: 14px;
	}

	.bone-compose {
		display: grid;
		gap: 6px;
		padding: 14px 20px 16px;
		background: var(--surface-subtle);
		border-top: 1px solid var(--border-subtle);
	}

	.chat > .card.log:has(> .bone-lines) {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}

	@media (max-width: 760px) {
		/*
		 * The log alone, which has the window from the room's name down to the dock (RoomShell's
		 * `fill`), with what is typed nearest the thumb. The channels are a press on the button by
		 * the name, and who is here a press on the discs past it.
		 */
		.chat {
			flex: 1;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr);
			grid-template-areas: 'log';
			min-height: 0;
		}

		.log {
			align-self: stretch;
			height: auto;
			min-height: 0;
		}

		/* A phone's keyboard has no Shift and Enter to explain. */
		.keys {
			display: none;
		}

		.list,
		.who {
			display: none;
		}
	}

	/* The buttons are a row of their own here, under the box (src/lib/talk/Channel.svelte). */
	@media (max-width: 374px) {
		.bone-compose {
			padding-bottom: 62px;
		}
	}
</style>
