<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { roomById } from '#lib/rooms.ts';
	import PresencePop from '#lib/settings/PresencePop.svelte';
	import Channel from '#lib/talk/Channel.svelte';
	import ChannelList from '#lib/talk/ChannelList.svelte';
	import { channelInSearch, MAIN, roomOf } from '#lib/talk/channels.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	/**
	 * The chat room: every room's channel (src/lib/talk/channels.ts), one at
	 * a time, with the list of them to switch between. Its own channel comes
	 * first, and is where a line goes that is said here without another
	 * channel open. Every other room's channel is the talk in that room, from
	 * the chat that opens over it (src/lib/talk/ChannelPanel.svelte), and
	 * can be read and joined from here as well: a line said here in the
	 * Forum's channel is in the Forum's chat.
	 *
	 * The channel open is in the address (`?channel=forum`), so it can be
	 * linked to: notifications and the back room link to a line's channel.
	 * The log itself, with its pins and its box, is src/lib/talk/Channel.svelte.
	 *
	 * In a wide window the list stands beside the log, over who is here; on a
	 * phone it is a strip over the log that slides sideways.
	 */

	const room = roomById('chat')!;
	const channel = $derived(channelInSearch(page.url.searchParams));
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

<RoomShell {room} title={other ? `${other.name} · ${room.name}` : room.name}>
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
			<div class="side">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="5.5em"></i></h3>
				<ul>
					{#each [54, 40, 62, 48, 58] as w (w)}
						<li>
							<i class="bone" style:--bone-s="12px" data-shape="block"></i>
							<i class="bone" style:--bone-w="{w}%"></i>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}

	<div class="chat">
		<div class="card log">
			{#key channel}
				<Channel {channel} place="chat" head={other ? channelHead : undefined} />
			{/key}
		</div>

		<div class="list">
			<ChannelList current={channel} />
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
							<!-- Anyone else's opens their card. -->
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

<!-- Over another room's channel: whose it is, who is in that room, and the way there. -->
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
	/* The log on the left; on the right, the channels and, under them, who is here. */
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
		height: calc(100dvh - var(--bar-h) - var(--cell) * 5);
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

	/* The bones: lines, a box, and a list beside them. */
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

	.side {
		grid-area: list;
		display: grid;
		gap: 12px;
	}

	.side ul {
		display: grid;
		gap: 12px;
	}

	.side li {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	@media (max-width: 760px) {
		/* The strip of channels, then the log. Who is here is a press on the discs by the room's name. */
		.chat {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto auto;
			grid-template-areas:
				'list'
				'log';
			gap: 10px;
		}

		/* The card runs from under the strip to just over the dock, with what is typed nearest the thumb. */
		.log {
			height: calc(100dvh - var(--chrome-h) - var(--cell) * 2.5 - 50px);
			min-height: calc(var(--cell) * 6);
		}

		.channel-head {
			padding: 4px 6px 4px 12px;
		}

		.there {
			display: none;
		}

		/* A phone's keyboard has no Shift and Enter to explain. */
		.keys {
			display: none;
		}

		.who,
		.side {
			display: none;
		}
	}
</style>
