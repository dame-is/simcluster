<script module lang="ts">
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { CHANNELS, channelHref, roomOf, type ChannelId } from './channels.ts';
	import { talk } from './channels.svelte.ts';

	/**
	 * Every room's channel, for the chat room to switch between: each in its
	 * room's colour, with how many lines in it are new to you and how many
	 * people are in its room. A channel nobody has talked in yet is fainter.
	 *
	 * In a wide window it is a list beside the log. On a phone it is a strip
	 * over the log that slides sideways, the channel open in the middle of
	 * it. Each is a link to the chat room on that channel, so a channel has
	 * an address of its own.
	 *
	 * While the rooms open, `bones` stands in for it: a bone for each
	 * channel, about as wide as its name.
	 */
	let { current }: { current: ChannelId } = $props();

	const talked = $derived(new Set(store.db.messages.map((line) => line.channel)));

	/** The channel open, brought into the strip's view on a phone; a list has nothing to scroll. */
	function inView(node: HTMLElement) {
		void current;
		const on = node.querySelector<HTMLElement>('[aria-current]');
		if (!on || node.scrollWidth <= node.clientWidth) return;
		const left = on.offsetLeft - (node.clientWidth - on.offsetWidth) / 2;
		node.scrollTo({ left, behavior: still() ? 'auto' : 'smooth' });
	}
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
	<ul {@attach inView}>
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
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
					style:--room={room.color}
					style:--on-room={room.on}
				>
					<i class="swatch" aria-hidden="true"></i>
					<span class="name">{room.name}</span>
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
	 * is absolute) are placed in the channel and not against the page. On a
	 * phone the strip scrolls, and without this the words of a channel far
	 * along it stood out past the window's right edge, widening the whole page
	 * so it slid sideways and a phone zoomed out to fit it.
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

	/* How many are new: in the room's colour. How many are in the room: quietly. */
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

	/* A phone: a strip over the log that slides sideways, a channel a tab. */
	@media (max-width: 760px) {
		.title {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}

		ul {
			display: flex;
			gap: 6px;
			margin-inline: calc(var(--page-edge) * -1);
			padding: 2px var(--page-edge);
			overflow-x: auto;
			overscroll-behavior-x: contain;
			scroll-padding-inline: var(--page-edge);
			scrollbar-width: none;
		}

		ul::-webkit-scrollbar {
			display: none;
		}

		li {
			flex: none;
		}

		.channel {
			gap: 8px;
			min-height: 36px;
			margin: 0;
			padding: 4px 10px;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-medium);
		}

		.channel[aria-current] {
			border-color: color-mix(in srgb, var(--room) 60%, var(--bg-elevated));
		}

		.name {
			flex: none;
		}
	}
</style>
