<script module lang="ts">
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { COLIBRI } from '#lib/atproto/config.ts';
	import { COLIBRI_HREF, COLIBRI_ID } from '#lib/colibri/address.ts';
	import { colibri } from '#lib/colibri/colibri.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { CHANNELS, channelHref, MAIN, roomOf, type ChannelId } from './channels.ts';
	import { talk } from './channels.svelte.ts';

	/**
	 * Every room's channel, for the chat room to switch between: each in its
	 * room's colour, with how many lines in it are new to you and how many
	 * people are in its room. In a wide window it is a list beside the log; on
	 * a phone it is in two columns, in what the room's name opens
	 * (./ChannelPicker.svelte). While the rooms open, `bones` stands in for the
	 * list beside the log.
	 *
	 * On a build that shows a channel of Colibri's (src/lib/colibri), it comes
	 * last, with a hollow mark, since it is no room's.
	 */
	let {
		current,
		onpick
	}: {
		current: ChannelId | typeof COLIBRI_ID;
		/** A channel was pressed: for whatever the list is open in to be put away. */
		onpick?: () => void;
	} = $props();

	const talked = $derived(new Set(store.db.messages.map((line) => line.channel)));
</script>

{#snippet bones()}
	<div class="channels">
		<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
		<h3 class="title"><i class="bone" style:--bone-w="5em"></i></h3>
		<ul>
			{#each CHANNELS as id (id)}
				<li>
					<span class="channel">
						<i class="bone mark" data-shape="block" style:--bone-w="12px" style:--bone-h="12px"></i>
						<i class="bone" style:--bone-w="{roomOf(id).name.length * 0.5}em"></i>
					</span>
				</li>
			{/each}
		</ul>
	</div>
{/snippet}

<nav class="channels" aria-label="Channels">
	<h3 class="title">Channels</h3>
	<ul>
		{#each CHANNELS as id (id)}
			{const room = $derived(roomOf(id))}
			{const fresh = $derived(id === current ? 0 : talk.unseen(id))}
			{const there = $derived(presence.in(id).length)}
			<li>
				<a
					class="channel"
					href={resolve(channelHref(id))}
					aria-current={id === current ? 'page' : undefined}
					data-quiet={!talked.has(id) || undefined}
					data-sveltekit-reset="false"
					onclick={onpick}
					style:--room={room.color}
					style:--on-room={room.on}
				>
					<i class="swatch" aria-hidden="true"></i>
					<span class="name">{display.phone ? (room.short ?? room.name) : room.name}</span>
					{#if fresh}
						<span class="fresh mono"><Roll value={fresh > 99 ? '99+' : fresh} /></span>
						<span class="sr-only">, {fresh} new</span>
					{:else if there}
						<span class="there mono" title="{there} in {room.name} now" aria-hidden="true">
							<svg viewBox="0 0 16 16" width="11" height="11">
								<circle
									cx="8"
									cy="5.5"
									r="2.5"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
								/>
								<path
									d="M3.5 13.5a4.5 4.5 0 0 1 9 0"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
								/>
							</svg>
							{there}
						</span>
						<span class="sr-only">, {there} in the room now</span>
					{/if}
				</a>
			</li>
		{/each}
		{#if COLIBRI}
			<li>
				<a
					class="channel"
					href={resolve(COLIBRI_HREF)}
					aria-current={current === COLIBRI_ID ? 'page' : undefined}
					data-sveltekit-reset="false"
					onclick={onpick}
					style:--room={roomOf(MAIN).color}
				>
					<i class="swatch" data-hollow aria-hidden="true"></i>
					<span class="name">{colibri.space?.talk.name ?? 'Colibri'}</span>
					{#if colibri.space?.talk.name}<span class="small muted">Colibri</span>{/if}
				</a>
			</li>
		{/if}
	</ul>
</nav>

<style>
	.channels {
		display: grid;
		gap: 8px;
		min-width: 0;
	}

	ul {
		display: grid;
		gap: 2px;
	}

	/*
	 * Positioned, so the words for a screen reader inside it (.sr-only, which
	 * is absolute) are placed in the channel and not against the page, which
	 * those of a channel past the window's edge would make wider or taller.
	 */
	.channel {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 34px;
		margin-inline: -6px;
		padding: 4px 6px;
		font-weight: 600;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
		transition: background var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.channel:hover {
			background: var(--bg-secondary);
		}
	}

	.channel[aria-current] {
		background: color-mix(in srgb, var(--room) 16%, var(--bg-elevated));
	}

	.channel[data-quiet]:not([aria-current]) .name {
		color: var(--text-tertiary);
		font-weight: 500;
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

	.mark {
		flex: none;
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.fresh,
	.there {
		flex: none;
		min-width: 1.6em;
		padding: 2px 6px;
		font-size: calc(0.8rem * var(--mono-scale));
		text-align: center;
		border-radius: var(--radius-pill);
	}

	.fresh {
		color: var(--on-room);
		background: var(--room);
	}

	.there {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		color: var(--text-tertiary);
	}

	/* A phone: every channel at once, in two columns, each tall enough to press. What it is open in has the title. */
	@media (max-width: 760px) {
		.title {
			display: none;
		}

		ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 2px 4px;
		}

		.channel {
			gap: 8px;
			min-height: 44px;
			margin: 0;
			padding: 4px 8px;
		}
	}
</style>
