<script lang="ts">
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import { thumb } from './motion.ts';

	/**
	 * Light or dark, and the palette: the same controls in the site's bar and
	 * on the Appearance page under Settings (src/routes/settings/appearance).
	 * A choice holds at once, and goes to the person's account when they are
	 * signed in (src/lib/settings).
	 *
	 * Where what holds it is wide and says so (a container, as that page's
	 * card is), the palettes stand two abreast.
	 */
</script>

<div class="shades switch" role="group" aria-label="Light or dark" {@attach thumb}>
	{#each THEMES as t (t.id)}
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={theme.choice === t.id}
			onclick={() => settings.set({ theme: t.id })}
		>
			{t.name}
		</button>
	{/each}
</div>
<ul class="palettes" aria-label="Palette">
	{#each PALETTES as p (p.id)}
		<li>
			<button
				class="palette"
				type="button"
				aria-pressed={theme.palette === p.id}
				onclick={() => settings.set({ palette: p.id })}
			>
				<!-- The chips wear the palette they stand for, whatever the page is wearing. -->
				<span class="chips" data-palette={p.id} data-theme={theme.shade} aria-hidden="true">
					<i style:background="var(--data-1)"></i>
					<i style:background="var(--data-2)"></i>
					<i style:background="var(--data-3)"></i>
					<i style:background="var(--data-4)"></i>
				</span>
				<span class="palette-name">{p.name}</span>
				<span class="palette-about">{p.about}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	.shades {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
	}

	.palettes {
		display: grid;
		gap: 2px;
		margin: 0 -8px;
	}

	.palette {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0 12px;
		align-items: center;
		width: 100%;
		padding: 7px 8px;
		text-align: left;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.palette:hover {
		background: var(--bg-secondary);
	}

	.palette[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.chips {
		grid-row: span 2;
		display: flex;
		gap: 3px;
		padding: 5px;
		background: var(--bg-primary);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
	}

	.chips i {
		width: 12px;
		height: 22px;
		border-radius: 1px;
	}

	.palette-name {
		font-weight: 600;
		line-height: 1.25;
	}

	.palette-about {
		font-size: 0.82rem;
		line-height: 1.25;
		color: var(--text-tertiary);
	}

	@media (max-width: 760px) {
		.palette {
			min-height: 48px;
		}
	}

	@container (min-width: 520px) {
		.shades {
			max-width: 360px;
		}

		.palettes {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 2px 8px;
		}
	}
</style>
