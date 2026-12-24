<script lang="ts">
	import { resolve } from '$app/paths';
	import { COLIBRI } from '#lib/atproto/config.ts';
	import { COLIBRI_ID } from '#lib/colibri/address.ts';
	import { fades } from '#lib/ui/fades.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import ChannelList from './ChannelList.svelte';
	import { CHANNELS, MAIN, roomOf, type ChannelId } from './channels.ts';
	import { talk } from './channels.svelte.ts';

	/**
	 * The way from one channel to another on a phone: a button beside the chat
	 * room's name (RoomShell's `beside`, src/lib/ui/RoomShell.svelte), on the
	 * one line with it. In the room's own channel it says "Channels"; in
	 * another room's it names that room, in the room's colour, so the heading
	 * reads "Chat, Directory". Pressed, it unrolls the list of channels
	 * (./ChannelList.svelte) under the heading, with the way to the channel's
	 * room at its foot. On its corner is how many lines are new in the other
	 * channels, which the list says one by one.
	 *
	 * In a channel of Colibri's (src/lib/colibri) it says Colibri, and the way
	 * at the foot goes there.
	 *
	 * A wide window has the list beside the log instead (src/routes/chat).
	 */
	let { current }: { current: ChannelId | typeof COLIBRI_ID } = $props();

	const id = $props.id();
	const colibri = $derived(current === COLIBRI_ID);
	const room = $derived(roomOf(current === COLIBRI_ID ? MAIN : current));
	const other = $derived(current !== MAIN);
	const fresh = $derived(
		CHANNELS.reduce((sum, channel) => sum + (channel === current ? 0 : talk.unseen(channel)), 0)
	);
	let sheet = $state<HTMLElement>();
	const hide = () => sheet?.hidePopover();
</script>

<button
	class="btn chip"
	data-size="small"
	data-other={other || undefined}
	type="button"
	popovertarget="{id}-pop"
	style:--room={room.color}
	style:--on-room={room.on}
>
	{#if other}
		<i class="swatch" data-hollow={colibri || undefined} aria-hidden="true"></i>
		<span class="sr-only">Channel: </span>
		<span class="name">{colibri ? 'Colibri' : (room.short ?? room.name)}</span>
		<span class="sr-only">. Choose another</span>
	{:else}
		<span class="name">Channels</span>
	{/if}
	<svg class="chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
		<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" />
	</svg>
	{#if fresh}
		<span class="fresh mono" aria-hidden="true"><Roll value={fresh > 99 ? '99+' : fresh} /></span>
		<span class="sr-only">, {fresh} new in the others</span>
	{/if}
</button>

<div id="{id}-pop" class="sheet" popover bind:this={sheet}>
	<div class="head">
		<h3>Channels</h3>
		<SheetClose target="{id}-pop" />
	</div>
	<div class="scroll" {@attach fades}>
		<ChannelList {current} onpick={hide} />
	</div>
	{#if colibri}
		<div class="foot">
			<a class="go" href={COLIBRI?.page} target="_blank" rel="noopener noreferrer" onclick={hide}>
				Open it on Colibri
			</a>
		</div>
	{:else if other}
		<div class="foot">
			<a class="go" href={resolve(room.path)} onclick={hide}>
				Go to {room.name}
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
</div>

<style>
	/* A small button, as the Chat button in another room's heading is, that gives way to who is here when the line is full. */
	.chip {
		position: relative;
		gap: 4px;
		min-width: 0;
		padding-inline: 8px;
	}

	/* Another room's channel: lit in that room's colour, as the channel open is in the list. */
	.chip[data-other] {
		background: color-mix(in srgb, var(--room) 16%, var(--bg-elevated));
		border-color: color-mix(in srgb, var(--room) 60%, var(--bg-elevated));
	}

	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.swatch[data-hollow] {
		background: none;
		border: 2px solid var(--room);
	}

	.name {
		min-width: 0;
		overflow: hidden;
		/* The button's line is as tall as its letters, which would cut the tails off them. */
		line-height: 1.3;
		text-overflow: ellipsis;
	}

	.chevron {
		flex: none;
		margin-inline: -2px;
		color: var(--text-secondary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.chip:has(+ .sheet:popover-open) .chevron {
		rotate: 180deg;
	}

	/* How many lines are new in the other channels, on the button's corner: in ink, since they can be in any room's. */
	.fresh {
		position: absolute;
		top: -6px;
		right: -8px;
		min-width: 1.7em;
		padding: 2px 5px;
		font-size: calc(0.72rem * var(--mono-scale));
		font-weight: 600;
		line-height: 1.3;
		text-align: center;
		color: var(--bg-primary);
		background: var(--text-primary);
		border-radius: var(--radius-pill);
		box-shadow: 0 0 0 2px var(--bg-primary);
	}

	/* It unrolls downward under the heading, as who is here does out of the discs beside it (src/lib/floor/HereNow.svelte). */
	.sheet {
		position: fixed;
		inset: calc(var(--room-top) + 6px) var(--dock-gap) auto;
		width: auto;
		max-height: calc(100dvh - var(--room-top) - var(--dock-space) - 12px);
		margin: 0;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: channels-shut var(--motion-quick) var(--ease-exit) both;
	}

	.sheet:popover-open {
		display: flex;
		flex-direction: column;
		animation: channels-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes channels-open {
		from {
			clip-path: inset(-24px -24px 100% -24px);
		}

		to {
			clip-path: inset(-24px);
		}
	}

	@keyframes channels-shut {
		from {
			clip-path: inset(-24px);
		}

		to {
			clip-path: inset(-24px -24px 100% -24px);
		}
	}

	.head {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 14px 16px 6px;
	}

	.head h3 {
		margin: 0;
	}

	.scroll {
		min-height: 0;
		padding: 0 8px 8px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.foot {
		flex: none;
		padding: 4px 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.go {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 44px;
		padding: 4px 8px;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.go svg {
		flex: none;
		color: var(--text-tertiary);
	}

	@media (hover: hover) {
		.go:hover {
			background: var(--bg-secondary);
		}
	}
</style>
