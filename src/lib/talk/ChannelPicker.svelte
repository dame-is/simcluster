<script lang="ts">
	import { resolve } from '$app/paths';
	import { fades } from '#lib/ui/fades.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import ChannelList from './ChannelList.svelte';
	import { CHANNELS, MAIN, roomOf, type ChannelId } from './channels.ts';
	import { talk } from './channels.svelte.ts';

	/**
	 * The chat room's name on a phone, which is also the way from one channel
	 * to another (RoomShell's `heading`, src/lib/ui/RoomShell.svelte). In
	 * another room's channel it is that room's name with "Chat" in small over
	 * it, since the name by itself would be the room's own page. Pressed, it
	 * unrolls the list of channels (./ChannelList.svelte) under the name, with
	 * the way to the channel's room at its foot. After the name is how many
	 * lines are new in the other channels, which the list says one by one.
	 *
	 * A wide window has the list beside the log instead (src/routes/chat).
	 */
	let { current }: { current: ChannelId } = $props();

	const id = $props.id();
	const room = $derived(roomOf(current));
	const fresh = $derived(
		CHANNELS.reduce((sum, channel) => sum + (channel === current ? 0 : talk.unseen(channel)), 0)
	);
	let sheet = $state<HTMLElement>();
	const hide = () => sheet?.hidePopover();
</script>

<h1 class="display" style:--room={room.color} style:--on-room={room.on}>
	<button class="picker" type="button" popovertarget="{id}-pop">
		<i class="swatch" aria-hidden="true"></i>
		<span class="names">
			{#if current !== MAIN}<span class="over mono">{roomOf(MAIN).name}</span>{/if}
			<span class="name">{room.short ?? room.name}</span>
		</span>
		<svg class="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" />
		</svg>
		{#if fresh}
			<span class="fresh mono" aria-hidden="true"><Roll value={fresh > 99 ? '99+' : fresh} /></span>
		{/if}
		<span class="sr-only">
			. Choose a channel{fresh ? `: ${fresh} new in the others` : ''}
		</span>
	</button>
</h1>

<div id="{id}-pop" class="sheet" popover bind:this={sheet}>
	<div class="head">
		<h3>Channels</h3>
		<SheetClose target="{id}-pop" />
	</div>
	<div class="scroll" {@attach fades}>
		<ChannelList {current} onpick={hide} />
	</div>
	{#if current !== MAIN}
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
	h1 {
		min-width: 0;
		font-size: 1.6rem;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	/* The whole height of the bar the name stands in, to be easy to press. */
	.picker {
		display: flex;
		align-items: center;
		gap: 10px;
		/* As wide as the heading and the margins past it. */
		max-width: calc(100% + 16px);
		min-height: 44px;
		margin: 0 -8px;
		padding: 0 8px;
		font: inherit;
		letter-spacing: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		transition: background var(--motion-quick) var(--ease-soft);
	}

	h1:has(+ .sheet:popover-open) .picker {
		background: color-mix(in srgb, var(--room) 12%, transparent);
	}

	.swatch {
		flex: none;
		width: 16px;
		height: 16px;
		background: var(--room);
		border-radius: min(4px, var(--radius-control));
	}

	.names {
		display: grid;
		min-width: 0;
	}

	.over {
		font-size: calc(0.75rem * var(--mono-scale));
		font-weight: 600;
		line-height: 1.2;
		color: var(--text-secondary);
	}

	/* Under it the name is smaller, so the two are no taller than one name is, and a long one has room. */
	.over + .name {
		font-size: 1.25rem;
		line-height: 1.2;
	}

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.chevron {
		flex: none;
		margin-left: -4px;
		color: var(--text-secondary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	h1:has(+ .sheet:popover-open) .chevron {
		rotate: 180deg;
	}

	/* How many lines are new in the other channels: in ink, since they can be in any room's. */
	.fresh {
		flex: none;
		min-width: 1.6em;
		margin-left: -4px;
		padding: 2px 6px;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 600;
		line-height: 1.5;
		text-align: center;
		color: var(--bg-primary);
		background: var(--text-primary);
		border-radius: var(--radius-pill);
	}

	/* It unrolls downward out of the name, as who is here does out of the discs beside it (src/lib/floor/HereNow.svelte). */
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

	/* The smallest phones need the swatch's width for the name, which is in the same colour. */
	@media (max-width: 374px) {
		.swatch {
			display: none;
		}
	}

	@media (hover: hover) {
		.picker:hover {
			background: color-mix(in srgb, var(--room) 12%, transparent);
		}

		.go:hover {
			background: var(--bg-secondary);
		}
	}
</style>
