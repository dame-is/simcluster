<script lang="ts">
	import { flushSync } from 'svelte';
	import { resolve } from '$app/paths';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import {
		CLIENT_GROUPS,
		CLIENTS,
		FEATURED_CLIENTS,
		linkIn,
		targetOf,
		type Client,
		type Target
	} from './clients.ts';
	import { client } from './client.svelte.ts';

	/**
	 * The list that opens from a Bluesky link while the site asks which app
	 * to open it in (./client.svelte.ts): until someone picks an app or has
	 * declared one, or when they picked asking each time. One copy for the
	 * whole page, in the layout.
	 *
	 * It hears every press on the page, and takes a plain press on a link to
	 * a profile or a post on bsky.app (what `targetOf` reads). The link
	 * itself still goes to bsky.app, so a press with a modifier key or the
	 * middle button, opening it in a new tab, or copying its address, works
	 * as it always did. A mention of a member (`data-peek`) is left alone: a
	 * press on it opens their card (src/lib/directory/Peek.svelte), and the
	 * card's own link to their profile is one this list does open from. The
	 * list grows out of the link in a wide window, and comes up from the dock
	 * as a sheet on a phone.
	 *
	 * Each app in it is a link to the same post or profile there, opening
	 * where the link pressed would have (a new tab, if it said so). With
	 * "Always use the app I pick" ticked, the app picked becomes the choice
	 * for every link, kept like the other settings.
	 */

	let node = $state<HTMLElement>();
	/** What in it scrolls: everything under the heading. */
	let body = $state<HTMLElement>();
	/** The bsky.app link pressed, and what it points at. */
	let href = $state('');
	let target = $state<Target | null>(null);
	/** Whether the link pressed opened in a new tab. */
	let fresh = $state(false);
	let remember = $state(false);
	let more = $state(false);
	let marks = $state<Record<string, string>>({});
	/** The link pressed, to give the focus back to. */
	let from: HTMLElement | null = null;

	function onclick(event: MouseEvent) {
		if (!client.asking || event.defaultPrevented || event.button !== 0) return;
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = (event.target as Element | null)?.closest?.('a[href]');
		if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return;
		if (!node || node.contains(link) || link.hasAttribute('data-peek')) return;
		const found = targetOf(link.href);
		if (!found) return;
		event.preventDefault();
		from = link;
		href = link.href;
		target = found;
		fresh = link.target === '_blank';
		remember = false;
		more = false;
		// Where the link is, before opening the list puts away anything it was in that the list is not over.
		const rect = link.getBoundingClientRect();
		// The list for this link, drawn now, so that `place` can measure it.
		flushSync();
		// From a link inside another popover (a card from a name), it opens over that one.
		node.showPopover({ source: link });
		place(rect);
		marksOnce();
		requestAnimationFrame(() => node?.querySelector<HTMLElement>('.app')?.focus());
	}

	/** Grow out of the link: below it if the list fits, above if there is more room there. */
	function place(rect: DOMRect) {
		if (!node) return;
		const width = Math.min(320, innerWidth - 32);
		const below = innerHeight - rect.bottom;
		// As tall as it would stand with nothing cut off: the list in it may already be scrolling.
		const tall = node.scrollHeight - (body?.clientHeight ?? 0) + (body?.scrollHeight ?? 0);
		const up = below < tall + 28 && rect.top > below;
		const x = Math.max(16, Math.min(rect.left, innerWidth - width - 16));
		node.style.setProperty('--x', `${x}px`);
		node.style.setProperty('--top', up ? 'auto' : `${rect.bottom + 6}px`);
		node.style.setProperty('--bottom', up ? `${innerHeight - rect.top + 6}px` : 'auto');
		node.style.setProperty('--room', `${(up ? rect.top : below) - 22}px`);
		const middle = Math.max(12, Math.min(rect.left + rect.width / 2 - x, width - 12));
		node.style.setProperty('--origin', `${middle}px ${up ? '100%' : '0'}`);
	}

	function marksOnce() {
		if (Object.keys(marks).length) return;
		import('@aturi.to/waypoints/icons')
			.then(({ getWaypointIconSvg }) => {
				marks = Object.fromEntries(CLIENTS.map((c) => [c.id, getWaypointIconSvg(c.id) ?? '']));
			})
			// Without them the list still works: the names are what matter.
			.catch(() => undefined);
	}

	function picked(app: Client) {
		if (remember) settings.set({ blueskyClient: app.id });
		// A new tab leaves this page here, so the list goes; otherwise the page is leaving anyway.
		if (fresh) node?.hidePopover();
	}

	function toggled(event: ToggleEvent) {
		if (event.newState !== 'closed') return;
		// Back to the link, if the focus was in the list (and not moved elsewhere by a press outside).
		if (
			!document.activeElement ||
			document.activeElement === document.body ||
			node?.contains(document.activeElement)
		) {
			from?.focus({ preventScroll: true });
		}
		from = null;
	}
</script>

<svelte:document onclickcapture={onclick} />

{#snippet row(app: Client)}
	<li>
		<a
			class="app"
			href={linkIn(app.id, href)}
			target={fresh ? '_blank' : undefined}
			rel="noopener noreferrer"
			onclick={() => picked(app)}
		>
			<span class="mark" aria-hidden="true">
				<!-- The marks are fixed markup from the catalog's package, not anything a person wrote. -->
				{#if marks[app.id]}{@html marks[app.id]}{:else}{app.name.slice(0, 1)}{/if}
			</span>
			<span class="name">{app.name}</span>
			<span class="host mono">{app.host}</span>
		</a>
	</li>
{/snippet}

<div
	class="pick"
	popover
	role="dialog"
	aria-labelledby="link-picker-title"
	bind:this={node}
	ontoggle={toggled}
>
	<div class="head">
		<h2 id="link-picker-title">
			Open {target?.kind === 'post' ? 'this post' : 'this profile'} in
		</h2>
		<button
			class="btn close"
			type="button"
			data-size="small"
			data-kind="quiet"
			onclick={() => node?.hidePopover()}
		>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
			</svg>
			<span class="sr-only">Close</span>
		</button>
	</div>
	{#if target}
		<div class="body" bind:this={body} {@attach fades}>
			<ul>
				{#each FEATURED_CLIENTS as app (app.id)}{@render row(app)}{/each}
			</ul>
			<details class="more" bind:open={more}>
				<summary>More apps</summary>
				{#each CLIENT_GROUPS as group (group.name)}
					<h3 class="small muted">{group.name}</h3>
					<ul>
						{#each group.clients as app (app.id)}{@render row(app)}{/each}
					</ul>
				{/each}
			</details>
			<label class="remember">
				<input type="checkbox" bind:checked={remember} />
				<span>Always use the app I pick</span>
			</label>
			<p class="small muted">
				Or choose in <a href={resolve('/settings/links')} onclick={() => node?.hidePopover()}>
					Settings
				</a>.
			</p>
		</div>
	{/if}
</div>

<style>
	.pick {
		position: fixed;
		inset: var(--top, 80px) auto var(--bottom, auto) var(--x, 16px);
		width: min(320px, calc(100vw - 32px));
		max-height: max(240px, var(--room, 70dvh));
		margin: 0;
		padding: 0;
		font-size: 1rem;
		line-height: 1.5;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transform-origin: var(--origin, 24px 0);
		opacity: 0;
		scale: 0.9;
		transition:
			opacity var(--motion-quick) var(--ease-soft),
			scale var(--motion-quick) var(--ease-soft),
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
	}

	/* The heading and its button stay put, and the list under them scrolls. */
	.pick:popover-open {
		display: flex;
		flex-direction: column;
		opacity: 1;
		scale: 1;
	}

	/* It grows out of the link it was opened from. */
	@starting-style {
		.pick:popover-open {
			opacity: 0;
			scale: 0.9;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pick,
		.pick:popover-open {
			scale: none;
		}
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 14px 0;
	}

	.body {
		display: grid;
		gap: 8px;
		padding: 8px 14px 14px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	h2 {
		font-size: 1rem;
	}

	h3 {
		margin: 8px 10px 2px;
		font-weight: 600;
	}

	ul {
		display: grid;
		gap: 2px;
	}

	.app {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
		min-height: 40px;
		padding: 0 10px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.app:hover {
			background: var(--bg-secondary);
		}
	}

	.app:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	/* The marks paint in the text's colour, and knock out to this paper where they cut a shape. */
	.mark {
		--bg-primary: var(--bg-elevated);
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		font-weight: 700;
	}

	.mark :global(svg) {
		width: 20px;
		height: 20px;
	}

	.name {
		font-weight: 600;
	}

	.host {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.more {
		padding-top: 6px;
		border-top: 1px solid var(--border-subtle);
	}

	.more summary {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 10px;
		font-weight: 600;
		color: var(--text-secondary);
		border-radius: var(--radius-control);
		cursor: pointer;
		list-style: none;
	}

	.more summary::-webkit-details-marker {
		display: none;
	}

	.more summary::before {
		content: '';
		width: 6px;
		height: 6px;
		border: solid currentColor;
		border-width: 0 1.5px 1.5px 0;
		rotate: -45deg;
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.more[open] summary::before {
		rotate: 45deg;
	}

	.more summary:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	.remember {
		display: flex;
		gap: 10px;
		align-items: center;
		min-height: 40px;
		padding: 6px 10px 0;
		border-top: 1px solid var(--border-subtle);
		cursor: pointer;
	}

	.remember input {
		width: 18px;
		height: 18px;
		accent-color: var(--text-accent);
	}

	.small.muted {
		padding: 0 10px;
	}

	/* On a phone, a sheet from the dock, like the other lists the page opens. */
	@media (max-width: 760px) {
		.pick {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			border-radius: var(--radius-dock);
			transform-origin: 50% 100%;
		}

		.pick::backdrop {
			background: var(--veil);
		}

		.app {
			min-height: 44px;
		}
	}
</style>
