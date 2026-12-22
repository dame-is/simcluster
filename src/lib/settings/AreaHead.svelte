<!--
  The head of one area's page under Settings (src/routes/settings): its name,
  a line on what it holds, and the page's title, all from the list of areas
  (./areas.ts).

  On a phone the page stands alone, so a link over the name leads back up to
  Settings. A wide window has the list of areas beside the page instead
  (src/routes/settings/+layout.svelte), and the link is left out.

  `device` is for an area that is kept in this browser only, all of it: the
  page wears the tag once, under its name, and its cards don't.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { SITE_NAME } from '#lib/site.ts';
	import { areaById, SETTINGS_PATH, type AreaId } from './areas.ts';

	let { id, device = false }: { id: AreaId; device?: boolean } = $props();

	const area = $derived(areaById(id));
</script>

<svelte:head>
	<title>{area.title} · {SITE_NAME}</title>
</svelte:head>

<header class="head">
	<a class="up mono" href={resolve(SETTINGS_PATH)}>
		<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
			<path
				d="M9.5 3.5 5 8l4.5 4.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		Settings
	</a>
	<h1 class="display">{area.name}</h1>
	<p class="lede">
		{area.about}
		{#if device}<span class="pill">This browser</span>{/if}
	</p>
</header>

<style>
	.head {
		display: grid;
		justify-items: start;
		gap: 4px;
		margin-bottom: 4px;
	}

	.up {
		display: none;
		align-items: center;
		gap: 4px;
		min-height: 32px;
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		text-decoration: none;
		color: var(--text-tertiary);
	}

	.up:hover {
		color: var(--text-primary);
	}

	h1 {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.lede {
		color: var(--text-secondary);
	}

	.pill {
		margin-left: 4px;
		vertical-align: 0.1em;
	}

	@media (max-width: 760px) {
		.up {
			display: inline-flex;
		}

		h1 {
			font-size: 2.2rem;
		}
	}
</style>
