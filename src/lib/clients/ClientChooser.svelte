<script lang="ts">
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import {
		ASK,
		CLIENT_GROUPS,
		CLIENTS,
		clientById,
		declaredName,
		FEATURED_CLIENTS,
		type Client
	} from './clients.ts';
	import { client } from './client.svelte.ts';

	/**
	 * The list of apps a Bluesky link can open in, to choose one. It is a
	 * popover with the given id, opened by any button that names it
	 * (`popovertarget`). In a wide window it hangs from that button; on a
	 * phone it comes up from the dock as a sheet. A choice holds at once and
	 * the list stays open, so the arrow keys can go down it; a press outside,
	 * Escape or Done puts it away.
	 *
	 * At the top, asking each time (the list that opens from a link,
	 * ./LinkPicker.svelte), and for someone who has declared an app in their
	 * Aturi declaration, following it. Then a few apps (FEATURED in
	 * ./clients.ts), and the rest folded under "More apps".
	 *
	 * The apps' marks come from Aturi's catalog too, and are only fetched the
	 * first time the list opens: one of them alone is 34KB.
	 */
	let { id }: { id: string } = $props();

	let node = $state<HTMLElement>();
	let body = $state<HTMLElement>();
	let marks = $state<Record<string, string>>({});
	/** Whether "More apps" is unfolded: it is whenever the app chosen is one of them. */
	let more = $state(false);

	/** Hang the list from the button that opened it, below it if there is room, above if not. */
	function place(event: ToggleEvent) {
		if (event.newState !== 'open' || !node) return;
		more = client.id !== null && client.picked === client.id && !clientById(client.id).featured;
		// Open at the top, or as near it as shows the app chosen.
		if (body) body.scrollTop = 0;
		requestAnimationFrame(() =>
			node?.querySelector('.app[data-on]')?.scrollIntoView({ block: 'nearest' })
		);
		const trigger = document.querySelector(`[popovertarget="${CSS.escape(id)}"]`);
		const rect = trigger?.getBoundingClientRect();
		if (rect) {
			const width = Math.min(340, innerWidth - 32);
			const below = innerHeight - rect.bottom;
			const up = below < 360 && rect.top > below;
			node.style.setProperty(
				'--x',
				`${Math.max(16, Math.min(rect.left, innerWidth - width - 16))}px`
			);
			node.style.setProperty('--top', up ? 'auto' : `${rect.bottom + 6}px`);
			node.style.setProperty('--bottom', up ? `${innerHeight - rect.top + 6}px` : 'auto');
			node.style.setProperty('--room', `${(up ? rect.top : below) - 22}px`);
		}
		if (!Object.keys(marks).length) {
			import('@aturi.to/waypoints/icons')
				.then(({ getWaypointIconSvg }) => {
					marks = Object.fromEntries(CLIENTS.map((c) => [c.id, getWaypointIconSvg(c.id) ?? '']));
				})
				// Without them the list still works: the names are what matter.
				.catch(() => undefined);
		}
	}
</script>

{#snippet way(value: string | null, on: boolean, name: string, note: string)}
	<li>
		<label class="app" data-on={on ? '' : undefined}>
			<input
				type="radio"
				name="{id}-app"
				value={value ?? ''}
				checked={on}
				onchange={() => settings.set({ blueskyClient: value })}
			/>
			<span class="mark" aria-hidden="true">
				<svg viewBox="0 0 16 16" width="14" height="14">
					{#if value === ASK}
						<path
							d="M3 4.5h10M3 8h10M3 11.5h6"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/>
					{:else}
						<path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.6" />
					{/if}
				</svg>
			</span>
			<span class="name">{name}</span>
			<span class="host mono">{note}</span>
		</label>
	</li>
{/snippet}

{#snippet row(app: Client)}
	<li>
		<label class="app" data-on={client.picked === app.id ? '' : undefined}>
			<input
				type="radio"
				name="{id}-app"
				value={app.id}
				checked={client.picked === app.id}
				onchange={() => settings.set({ blueskyClient: app.id })}
			/>
			<span class="mark" aria-hidden="true">
				<!-- The marks are fixed markup from the catalog's package, not anything a person wrote. -->
				{#if marks[app.id]}{@html marks[app.id]}{:else}{app.name.slice(0, 1)}{/if}
			</span>
			<span class="name">{app.name}</span>
			<span class="host mono">{app.host}</span>
		</label>
	</li>
{/snippet}

<div {id} class="choose" popover bind:this={node} onbeforetoggle={place}>
	<div class="head">
		<h2 id="{id}-title">Open Bluesky links in</h2>
		<button
			class="btn"
			type="button"
			data-size="small"
			data-kind="quiet"
			popovertarget={id}
			popovertargetaction="hide"
		>
			Done
		</button>
	</div>
	<div class="body" bind:this={body} {@attach fades}>
		<p class="small muted">
			For every link to a Bluesky profile or post on this site. It’s kept {settings.inAccount
				? 'in your account, for every device you sign in on'
				: 'in this browser'}.
		</p>
		<div role="radiogroup" aria-labelledby="{id}-title">
			<ul>
				{#if client.declared}
					{@render way(
						null,
						client.following,
						`As you declared: ${declaredName(client.declared)}`,
						'Aturi'
					)}
				{/if}
				{@render way(ASK, client.asking, 'Ask each time', 'a list by the link')}
				{#each FEATURED_CLIENTS as app (app.id)}{@render row(app)}{/each}
			</ul>
			<details class="more" bind:open={more}>
				<summary>More apps</summary>
				{#each CLIENT_GROUPS as group (group.name)}
					<h3>{group.name}</h3>
					<ul>
						{#each group.clients as app (app.id)}{@render row(app)}{/each}
					</ul>
				{/each}
			</details>
		</div>
		<p class="small muted">
			The apps and their marks come from <a href="https://aturi.to" rel="noopener noreferrer">
				Aturi’s
			</a>
			catalog of Atmosphere apps. Starter packs and feeds open on bsky.app whichever you choose.
		</p>
	</div>
</div>

<style>
	.choose {
		position: fixed;
		inset: var(--top, 80px) auto var(--bottom, auto) var(--x, 16px);
		width: min(340px, calc(100vw - 32px));
		max-height: max(240px, var(--room, 70dvh));
		margin: 0;
		padding: 0;
		/* Its own type, whatever the row or panel it was put in. */
		font-size: 1rem;
		line-height: 1.5;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		opacity: 0;
		transition:
			opacity var(--motion-quick) var(--ease-soft),
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
	}

	/* The heading and its button stay put, and what is under them scrolls. */
	.choose:popover-open {
		display: flex;
		flex-direction: column;
		opacity: 1;
	}

	@starting-style {
		.choose:popover-open {
			opacity: 0;
		}
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 16px 0;
	}

	.body {
		display: grid;
		gap: 8px;
		padding: 8px 16px 16px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	h2 {
		font-size: 1.02rem;
	}

	h3 {
		margin: 8px 0 4px;
	}

	.more {
		margin-top: 4px;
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

	/* A chevron that turns down when the list unfolds. */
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

	@media (hover: hover) {
		.more summary:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.more summary:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	ul {
		display: grid;
		gap: 2px;
	}

	/* A row per app: its mark, its name, its address, and the row filled in when it is the one. */
	.app {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
		min-height: 40px;
		padding: 0 10px;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.app:hover {
			background: var(--bg-secondary);
		}
	}

	.app[data-on] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.app:has(input:focus-visible) {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	.app input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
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

	.app[data-on] .mark {
		--bg-primary: var(--accent-soft);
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

	.app[data-on] .host {
		color: inherit;
	}

	/* On a phone, a sheet from the dock, like the other lists the page opens. */
	@media (max-width: 760px) {
		.choose {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			border-radius: var(--radius-dock);
		}

		.choose::backdrop {
			background: var(--veil);
		}

		.app {
			min-height: 44px;
		}
	}
</style>
