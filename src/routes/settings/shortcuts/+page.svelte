<script lang="ts">
	import { ACTIONS, GROUPS, PAGE_KEYS } from '#lib/keys/actions.ts';
	import Kbd from '#lib/keys/Kbd.svelte';
	import { MODES, type Mode } from '#lib/keys/keys.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import ShortcutRow from '#lib/keys/ShortcutRow.svelte';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import Switch from '#lib/ui/Switch.svelte';

	/**
	 * Keyboard shortcuts, an area of Settings (src/lib/settings/areas.ts):
	 * which are on, whether their keys are named beside the places and tools
	 * they are for, and the keys for each one (src/lib/keys). Kept in this
	 * browser only, since which keys come easily depends on the keyboard.
	 *
	 * Turning single keys off (or all of them) is there for anyone a letter
	 * by itself gets in the way of: someone who speaks to their computer, or
	 * whose hand rests on the keys. The whiteboard's own letters go off with
	 * the site's.
	 */

	const held = $derived(keys.platform === 'mac' ? '⌘' : 'Ctrl');
	const modes = $derived(
		MODES.map((id: Mode) => ({
			id,
			name: id === 'all' ? 'All' : id === 'held' ? `Only with ${held}` : 'Off'
		}))
	);

	const HINTS = [
		{ id: 'shown', name: 'Shown' },
		{ id: 'hidden', name: 'Hidden' }
	] as const;

	const anyChanged = $derived(
		keys.prefs.mode !== 'all' || !keys.prefs.hints || Object.keys(keys.prefs.bound).length > 0
	);
</script>

<AreaHead id="shortcuts" device />

<p class="how small muted">
	Press <Kbd binding="?" /> anywhere for the list of them, or
	<button class="link" type="button" onclick={() => keys.showSheet()}>open it here</button>.
	{#if !keys.desk}
		They need a keyboard, so a phone or tablet uses them only with one plugged in.
	{/if}
</p>

<Setting name="Shortcuts">
	{#snippet control(by)}
		<Switch
			options={modes}
			value={keys.prefs.mode}
			pick={(mode) => keys.set({ mode })}
			labelledby={by}
		/>
	{/snippet}
	<p>
		{#if keys.prefs.mode === 'all'}
			Every shortcut is on. None works while you’re typing in a box, except those held with {held}.
		{:else if keys.prefs.mode === 'held'}
			Only shortcuts held with {held}{keys.platform === 'mac' ? ', ⌃ or ⌥' : ' or Alt'} are on. A letter
			by itself does nothing, here or on the whiteboard, so speaking to your computer or resting a hand
			on the keys can’t set one off.
		{:else}
			No shortcut does anything, and the whiteboard’s letters are off too. The arrow keys still move
			Home, the Map and the timeline once you’ve pressed or tabbed to them.
		{/if}
	</p>
</Setting>

<Setting name="Hints">
	{#snippet control(by)}
		<Switch
			options={HINTS}
			value={keys.prefs.hints ? 'shown' : 'hidden'}
			pick={(id) => keys.set({ hints: id === 'shown' })}
			labelledby={by}
		/>
	{/snippet}
	<p>
		On a computer, a place’s keys are named beside it in the list of places and the overview, and a
		tool’s in its title. After G, a strip at the foot of the window says what each next key does.
	</p>
</Setting>

{#each GROUPS as group (group.id)}
	<Setting name={group.name}>
		<p class="small muted">{group.about}</p>
		<div class="rows" data-off={keys.prefs.mode === 'off' || undefined}>
			{#each ACTIONS.filter((action) => action.group === group.id) as action (action.id)}
				<ShortcutRow {action} />
			{/each}
		</div>
	</Setting>
{/each}

<Setting name="Keys a page keeps for itself">
	<p>
		These belong to the page they’re on and can’t be changed. While that page is open, a shortcut
		that starts with one of them waits for another page.
	</p>
	{#each PAGE_KEYS as page (page.id)}
		<div class="page-keys">
			<h3>{page.where}</h3>
			{#if page.focused}
				<p class="small muted">Once it has been pressed or tabbed to.</p>
			{/if}
			<dl>
				{#each page.keys as line (line.does)}
					<div
						class="line"
						data-off={(page.letters && !keys.letters && line.keys.some((k) => k.length === 1)) ||
							undefined}
					>
						<dt>{line.does}</dt>
						<dd>
							{#each line.keys as binding (binding)}<Kbd {binding} spoken />{/each}
						</dd>
					</div>
				{/each}
			</dl>
		</div>
	{/each}
</Setting>

<Setting name="Start again">
	{#snippet control()}
		<button
			class="btn"
			data-size="small"
			type="button"
			disabled={!anyChanged}
			onclick={() => keys.resetAll()}
		>
			Reset all
		</button>
	{/snippet}
	<p>Every shortcut back to the keys the site gives it, all of them on, with hints.</p>
</Setting>

<style>
	.how {
		margin-top: -8px;
	}

	.link {
		padding: 0;
		font: inherit;
		color: var(--text-link, var(--text-primary));
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.rows {
		display: grid;
	}

	.rows[data-off] {
		opacity: 0.55;
	}

	.page-keys {
		display: grid;
		gap: 4px;
		padding-top: 12px;
		border-top: 1px solid var(--border-subtle);
	}

	h3 {
		margin: 0;
	}

	dl {
		display: grid;
		gap: 1px;
	}

	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 30px;
	}

	.line[data-off] {
		opacity: 0.5;
	}

	dt {
		font-size: 0.92rem;
	}

	dd {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 6px;
	}
</style>
