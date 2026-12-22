<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { CORNER_MODES, corner } from '#lib/floor/corner.svelte.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import Appearance from '#lib/ui/Appearance.svelte';
	import { DOCK_MODES, DOCK_SIDES, dockFold } from '#lib/ui/dockfold.svelte.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Switch from '#lib/ui/Switch.svelte';

	/**
	 * Appearance, an area of Settings (src/lib/settings/areas.ts): light or
	 * dark and the palette, with the same controls as the button among the
	 * site's tools (src/lib/ui/Appearance.svelte), and what sits in the
	 * corners of the screen: for members the minimap
	 * (src/lib/floor/corner.svelte.ts), and on a phone whether the dock is
	 * folded into the mark (src/lib/ui/dockfold.svelte.ts).
	 *
	 * The colours go to the person's account once they sign in
	 * (src/lib/settings). The minimap and the dock stay in this browser,
	 * since they are about the screen in front of them.
	 */

	const member = $derived(access().kind === 'member');
</script>

<AreaHead id="appearance" />

<Setting name="Colours">
	<div class="look">
		<Appearance />
	</div>
</Setting>

{#if member}
	<Setting name="Minimap" device>
		{#snippet control(by)}
			<!-- A phone has no corner for it, so there is nothing there to choose. -->
			{#if !display.phone}
				<Switch
					options={CORNER_MODES}
					value={corner.mode}
					pick={(mode) => corner.set(mode)}
					labelledby={by}
				/>
			{/if}
		{/snippet}
		{#if display.phone}
			<p>
				A phone has no corner to spare, so the map of who is where heads the list of places, which
				the name of where you are in the dock opens.
			</p>
		{:else}
			<p>
				A small map of Home in the corner of every page but Home and About, with a dot for everyone
				who is around. Folded, it’s a button that says how many.
			</p>
		{/if}
	</Setting>
{/if}

<!-- A wide window has no dock: its tools are in the top corners. -->
{#if display.phone}
	<Setting name="Dock" device>
		{#snippet control(by)}
			<Switch
				options={DOCK_MODES}
				value={dockFold.mode}
				pick={(mode) => dockFold.set(mode)}
				labelledby={by}
			/>
		{/snippet}
		<p>
			Folded, the dock is only the site’s mark in a bottom corner, out of a thumb’s way. Press the
			mark and the dock comes out. It folds again when you scroll, press elsewhere or change page.
		</p>
		{#if dockFold.mode === 'folded'}
			<div class="sub">
				<h3 id="dock-side-title">Which corner</h3>
				<Switch
					options={DOCK_SIDES}
					value={dockFold.side}
					pick={(side) => dockFold.setSide(side)}
					labelledby="dock-side-title"
				/>
			</div>
		{/if}
	</Setting>
{/if}

<style>
	/* The palettes read the room they have: side by side where the card is wide (src/lib/ui/Appearance.svelte). */
	.look {
		display: grid;
		gap: 12px;
		container-type: inline-size;
	}

	.sub {
		display: grid;
		gap: 6px;
	}
</style>
