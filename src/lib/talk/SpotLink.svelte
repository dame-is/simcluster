<script lang="ts">
	import { goto } from '$app/navigation';
	import { store } from '#lib/data/store.svelte.ts';
	import { carry } from '#lib/ui/travel.ts';
	import { landing } from './landing.svelte.ts';
	import { labelOf, type Spot } from './spots.ts';

	/**
	 * A link in the chat or the forum to somewhere else on the site (a spot,
	 * ./spots.ts), drawn as a small tile of the room it goes to: the room's
	 * ink, the room's name, and what is there, by its name (a thread's title,
	 * who said a line and what they said), rather than the address.
	 *
	 * Pressing it goes there in the tab, and the move carries the link to
	 * what it names (src/lib/ui/travel.ts), where it is lit for a moment
	 * (./landing.svelte.ts). To somewhere on the page already open, the page
	 * moves to it. A press with a key held, or with another button, is left
	 * to the browser, so a spot can still be opened in a new tab.
	 *
	 * What is no longer there (deleted, taken down, older than the chat
	 * keeps) is drawn as an empty tile and says so. It is still a link, to
	 * the room it was in.
	 */
	let { spot, href, text }: { spot: Spot; href: string; text: string } = $props();

	const label = $derived(labelOf(spot, store.db, store.settled));
	const said = $derived(label.where ? `${label.where}: ${label.what}` : label.what);

	/**
	 * Follow it in the tab, as a move. Its own listener, and not one handed
	 * out from the page's root as Svelte's are, so it is heard before the
	 * router's and the router leaves it be.
	 */
	function follow(node: HTMLAnchorElement) {
		const press = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0) return;
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
			event.preventDefault();
			carry(node, spot.path);
			landing.go();
			const there = new URL(spot.path, location.href);
			const within = there.pathname === location.pathname && there.search === location.search;
			// Within the page, it moves to what the link names, and the window is not sent to the top.
			void goto(spot.path, within ? { reset: false } : {});
		};
		node.addEventListener('click', press);
		return () => node.removeEventListener('click', press);
	}
</script>

<a
	class={['spot', { gone: label.gone }]}
	{href}
	style:--spot={label.ink}
	aria-label={said}
	title={said === text ? undefined : said}
	data-kind={spot.what.kind}
	{@attach follow}
>
	<i class="spot-swatch" aria-hidden="true"></i>{#if label.where}<span class="spot-where">
			{label.where}
		</span>{/if}<span class="spot-what">{label.what}</span>
</a>

<style>
	/*
	 * Laid out in a line of words, as a link is, and at most as wide as the
	 * line. A long name is cut short with an ellipsis; the whole of it is in
	 * the link's title. The colours are a room tile's in small: its ink
	 * thinned for the paper and deepened for the room's name (src/app.css,
	 * and the palettes' test holds them to their contrast).
	 */
	.spot {
		display: inline-flex;
		align-items: baseline;
		gap: 5px;
		max-width: 100%;
		margin: 0 1px;
		padding: 0 6px 0 5px;
		color: var(--text-primary);
		font-weight: 600;
		line-height: 1.4;
		text-decoration: none;
		white-space: nowrap;
		vertical-align: bottom;
		background: color-mix(in srgb, var(--spot) var(--tile-mix), var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--spot) 45%, transparent);
		border-radius: var(--radius-control);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.spot:hover {
			background: color-mix(in srgb, var(--spot) calc(var(--tile-mix) * 1.8), var(--bg-elevated));
			border-color: var(--spot);
		}
	}

	.spot:active {
		border-color: var(--spot);
	}

	.spot-swatch {
		flex: none;
		align-self: center;
		width: 8px;
		height: 8px;
		background: var(--spot);
		border-radius: 2px;
	}

	.spot-where {
		flex: none;
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.78rem * var(--mono-scale));
		color: color-mix(in srgb, var(--spot) var(--name-mix), var(--text-primary));
	}

	.spot-what {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/*
	 * Gone: the tile is emptied, as a quoted post that has been deleted is
	 * in the Feed (src/lib/feed/PostEmbed.svelte). A dashed edge, no tint,
	 * quieter words and the room's colour only as the swatch's outline.
	 */
	.spot.gone {
		color: var(--text-secondary);
		font-weight: 500;
		background: var(--surface-subtle);
		border: 1px dashed var(--border-medium);
	}

	@media (hover: hover) {
		.spot.gone:hover {
			background: var(--surface-subtle);
			border-color: var(--text-tertiary);
		}
	}

	.spot.gone:active {
		border-color: var(--text-tertiary);
	}

	.gone .spot-swatch {
		background: none;
		box-shadow: inset 0 0 0 1.5px var(--spot);
	}

	.gone .spot-where {
		color: var(--text-secondary);
	}
</style>
