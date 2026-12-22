<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { keptNow, saidOf } from '#lib/settings/areas.svelte.ts';
	import { areaFor, AREAS, SETTINGS_PATH } from '#lib/settings/areas.ts';

	/**
	 * What every settings page stands in: the list of the areas Settings is
	 * sorted into (src/lib/settings/areas.ts), each with a few words on how
	 * it stands now, and the page itself.
	 *
	 * In a wide window the list stays down the left of every settings page,
	 * with the one that is open marked, so going from one area to another is
	 * one press. Its last row is the Settings page itself, which says where
	 * the settings are kept.
	 *
	 * A phone has no room for both. There the Settings page is the list, with
	 * where the settings are kept under it, and an area's page is that page
	 * alone, with a link back up over its name
	 * (src/lib/settings/AreaHead.svelte) and the dock's way up.
	 */

	let { children }: { children: Snippet } = $props();

	const here = $derived(areaFor(page.url.pathname));
	const kept = $derived(keptNow());
</script>

{#snippet arrow()}
	<svg class="go" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M6 3.5 10.5 8 6 12.5"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<div class="settings" data-inside={here ? '' : undefined}>
	<div class="side">
		<header class="title">
			<p class="kicker mono">Yours</p>
			{#if here}
				<p class="display name"><a href={resolve(SETTINGS_PATH)}>Settings</a></p>
			{:else}
				<h1 class="display name">Settings</h1>
			{/if}
		</header>

		<nav aria-label="Settings">
			<ul class="areas">
				{#each AREAS as area (area.id)}
					{const said = $derived(saidOf(area))}
					<li>
						<a
							class="area"
							href={resolve(area.path)}
							aria-current={here?.id === area.id ? 'page' : undefined}
						>
							<span class="what">
								<span class="area-name">{area.name}</span>
								{#if said === null}
									<i class="bone" style:--bone-w="7em"></i>
								{:else}
									<span class="said">{said}</span>
								{/if}
							</span>
							{@render arrow()}
						</a>
					</li>
				{/each}
				<li class="kept">
					<a class="area" href={resolve(SETTINGS_PATH)} aria-current={here ? undefined : 'page'}>
						<span class="what">
							<span class="area-name">Where they’re kept</span>
							{#if kept === null}
								<i class="bone" style:--bone-w="7em"></i>
							{:else}
								<span class="said">{kept}</span>
							{/if}
						</span>
					</a>
				</li>
			</ul>
		</nav>
	</div>

	<div class="pane">
		{@render children()}
	</div>
</div>

<style>
	.settings {
		display: grid;
		grid-template-columns: minmax(200px, 264px) minmax(0, 680px);
		justify-content: center;
		align-items: start;
		gap: 40px;
		width: min(984px, calc(100% - 2 * var(--page-edge)));
		margin: 0 auto;
		padding: calc(40px + var(--inset-top)) 0 calc(64px + var(--dock-space));
	}

	/*
	 * The list keeps its place while the page beside it scrolls, and scrolls
	 * itself in a short window. It is padded, and pulled out by as much, so
	 * that a row's edge can stand outside the words without being cut off.
	 */
	.side {
		position: sticky;
		top: calc(var(--bar-h) + var(--inset-top) + 16px);
		display: grid;
		gap: 14px;
		margin: 0 -12px;
		padding: 0 12px;
		max-height: calc(100dvh - var(--bar-h) - var(--inset-top) - 32px);
		overflow-y: auto;
		scrollbar-width: thin;
	}

	.kicker {
		display: none;
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-tertiary);
	}

	.name {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.name a {
		color: inherit;
		text-decoration: none;
	}

	.areas {
		display: grid;
		gap: 2px;
		/* The marked row's edge lines up with the name over it. */
		margin: 0 -12px;
	}

	.area {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		padding: 7px 12px;
		color: var(--text-primary);
		text-decoration: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.area:hover {
			background: var(--bg-secondary);
		}
	}

	.area[aria-current='page'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.what {
		display: grid;
		min-width: 0;
	}

	.area-name {
		font-weight: 600;
		line-height: 1.3;
	}

	.said {
		overflow: hidden;
		font-size: 0.84rem;
		line-height: 1.3;
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.what .bone {
		font-size: 0.84rem;
		line-height: 1.3;
	}

	.go {
		display: none;
		color: var(--text-tertiary);
	}

	/* Where they are kept is about all of them, so it stands apart at the foot. */
	.kept {
		margin-top: 6px;
		padding-top: 8px;
		border-top: 1px solid var(--border-subtle);
	}

	.pane {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
		min-width: 0;
	}

	/*
	 * A phone: the Settings page is the list, as a card of rows to press, and
	 * an area's page is the page alone.
	 */
	@media (max-width: 760px) {
		.settings {
			grid-template-columns: minmax(0, 1fr);
			gap: 20px;
			padding-top: calc(28px + var(--inset-top));
		}

		.settings[data-inside] .side {
			display: none;
		}

		.side {
			position: static;
			max-height: none;
			margin: 0;
			padding: 0;
			overflow: visible;
		}

		.kicker {
			display: block;
		}

		.name {
			font-size: 2.4rem;
		}

		.areas {
			gap: 0;
			margin: 0;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-medium);
			border-radius: var(--radius-card);
		}

		.areas li + li {
			border-top: 1px solid var(--border-subtle);
		}

		.area {
			min-height: 60px;
			padding: 10px 16px;
			border: 0;
			border-radius: 0;
		}

		.said {
			white-space: normal;
		}

		.go {
			display: block;
		}

		/* Where they are kept is on this page, under the list. */
		.areas .kept {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.area {
			transition: none;
		}
	}
</style>
