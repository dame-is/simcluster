<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { rise } from '#lib/ui/motion.ts';
	import Channel from './Channel.svelte';
	import { channelHref, roomOf } from './channels.ts';
	import { talk } from './channels.svelte.ts';

	/**
	 * The chat over a room: the room's own channel (./channels.ts), opened
	 * from the Chat button by the room's name (src/lib/ui/RoomShell.svelte),
	 * so people can talk wherever they are and the talk stays with the room.
	 * It stays open from room to room, showing each room's channel in turn,
	 * until it is put away: with its ×, the Chat button again, or Escape in
	 * its box.
	 *
	 * In a wide window it stands in the bottom corner, where the minimap
	 * stands when it is put away (the minimap steps aside for it:
	 * src/lib/floor/MinimapCorner.svelte). On a phone it is a sheet over the
	 * foot of the room, just over the dock.
	 *
	 * It is not drawn in the chat room, which has every channel already, nor
	 * on Home or the pages that are not rooms, nor for anyone the rooms are
	 * not open to. "All channels" goes to the chat room on this room's
	 * channel, for the list of the others and room to read.
	 */

	const uid = $props.id();
	const channel = $derived(talk.openOver(page.url.pathname));
	const room = $derived(channel ? roomOf(channel) : null);

	/** Escape puts it away, unless it was meant for something open in it: a list of names, a menu. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		if ((event.target as Element | null)?.closest('[popover]')) return;
		talk.hide();
	}
</script>

{#if channel && room}
	<section
		id="channel-panel"
		class="card channel-panel"
		aria-labelledby="{uid}-title"
		style:--room={room.color}
		style:--on-room={room.on}
		in:rise={{ y: 12 }}
		out:rise
	>
		<header class="head">
			<i class="swatch" aria-hidden="true"></i>
			<h2 id="{uid}-title" class="title">
				{room.name} <span class="muted">chat</span>
			</h2>
			<a
				class="btn all"
				data-kind="quiet"
				data-size="small"
				href={resolve(channelHref(channel))}
				title="This channel and every other, in the chat room"
			>
				All channels
			</a>
			<button
				class="btn shut"
				data-kind="quiet"
				data-size="small"
				type="button"
				title="Put the chat away"
				onclick={() => talk.hide()}
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
				<span class="sr-only">Put the chat away</span>
			</button>
		</header>
		<!-- svelte-ignore a11y_no_static_element_interactions (Escape anywhere in it puts it away; the × is the way for a press) -->
		<div class="body" {onkeydown}>
			{#key channel}
				<Channel {channel} place={channel} compact />
			{/key}
		</div>
	</section>
{/if}

<style>
	/*
	 * In the bottom corner of the window, over the room, clear of the little
	 * player when it is out, and no taller than the window leaves under the
	 * site's tools. The page moves under it from room to room; it stays.
	 */
	.channel-panel {
		position: fixed;
		right: var(--tool-edge);
		bottom: calc(var(--tool-edge) + var(--dock-space));
		z-index: 30;
		display: flex;
		flex-direction: column;
		width: min(400px, calc(100vw - 2 * var(--tool-edge)));
		height: min(620px, calc(100dvh - var(--bar-h) - var(--dock-space) - 3 * var(--tool-edge)));
		overflow: hidden;
		box-shadow: var(--shadow-pop);
		view-transition-name: channel-panel;
	}

	.head {
		display: flex;
		flex: none;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 4px 6px 4px 14px;
		border-top: 3px solid var(--room);
		border-bottom: 1px solid var(--border-subtle);
	}

	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-size: 1rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title .muted {
		font-weight: 500;
	}

	.shut {
		width: 32px;
		padding: 0;
		color: var(--text-tertiary);
	}

	.body {
		flex: 1;
		min-height: 0;
	}

	/* A phone: a sheet across the foot of the room, over the dock. */
	@media (max-width: 760px) {
		.channel-panel {
			right: 8px;
			bottom: calc(var(--dock-space) + 4px);
			left: 8px;
			width: auto;
			height: min(70dvh, calc(100dvh - var(--dock-space) - var(--inset-top) - 24px));
		}

		.shut {
			width: 40px;
		}
	}
</style>
