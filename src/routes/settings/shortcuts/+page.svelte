<script lang="ts">
	import { resolve } from '$app/paths';
	import { ACTIONS, GROUPS, PAGE_KEYS } from '#lib/keys/actions.ts';
	import Kbd from '#lib/keys/Kbd.svelte';
	import { MODES, type Mode } from '#lib/keys/keys.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import ShortcutRow from '#lib/keys/ShortcutRow.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import { thumb } from '#lib/ui/motion.ts';

	/**
	 * The keyboard shortcuts, and the way to change them: which are on, whether
	 * their keys are named beside the places and tools they are for, and the
	 * keys for each one (src/lib/keys). Kept in this browser only, since which
	 * keys come easily depends on the keyboard.
	 *
	 * Turning single keys off (or all of them) is there for anyone a letter
	 * by itself gets in the way of: someone who speaks to their computer, or
	 * whose hand rests on the keys. The whiteboard's own letters go off with
	 * the site's.
	 */

	const held = $derived(keys.platform === 'mac' ? '⌘' : 'Ctrl');
	const MODE_NAMES: Record<Mode, () => string> = {
		all: () => 'All',
		held: () => `Only with ${held}`,
		off: () => 'Off'
	};

	const anyChanged = $derived(
		keys.prefs.mode !== 'all' || !keys.prefs.hints || Object.keys(keys.prefs.bound).length > 0
	);
</script>

<svelte:head>
	<title>Keyboard shortcuts · {SITE_NAME}</title>
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Settings</p>
		<h1 class="display">Keyboard shortcuts</h1>
		<p class="lede">
			Keys for getting about the site without the pointer. Change any of them, give one more keys,
			or turn them off. Kept in this browser.
		</p>
		<p class="small muted">
			Press <Kbd binding="?" /> anywhere on the site for the list of them, or
			<button class="link" type="button" onclick={() => keys.showSheet()}>open it here</button>.
			{#if !keys.desk}
				They are for a keyboard, so on a phone or a tablet they work only with one plugged in.
			{/if}
		</p>
	</section>

	<section class="card" aria-labelledby="mode-title">
		<h2 id="mode-title">Shortcuts</h2>
		<div class="switch modes" role="group" aria-label="Which shortcuts are on" {@attach thumb}>
			{#each MODES as mode (mode)}
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={keys.prefs.mode === mode}
					onclick={() => keys.set({ mode })}
				>
					{MODE_NAMES[mode]()}
				</button>
			{/each}
		</div>
		<p>
			{#if keys.prefs.mode === 'all'}
				Every shortcut is on, letters by themselves included. None of them works while you’re typing
				in a box, except those held with {held}.
			{:else if keys.prefs.mode === 'held'}
				Only shortcuts held with {held}{keys.platform === 'mac' ? ', ⌃ or ⌥' : ' or Alt'} are on. A letter
				or a sign by itself does nothing, here or on the whiteboard, so speaking to your computer or resting
				a hand on the keys can’t set one off.
			{:else}
				No shortcut does anything, and the whiteboard’s letters are off too. The arrow keys still
				move Home, the Map and the timeline once you’ve pressed or tabbed to them.
			{/if}
		</p>
	</section>

	<section class="card" aria-labelledby="hints-title">
		<h2 id="hints-title">Hints</h2>
		<div class="switch hints" role="group" aria-label="Hints" {@attach thumb}>
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={keys.prefs.hints}
				onclick={() => keys.set({ hints: true })}
			>
				Shown
			</button>
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={!keys.prefs.hints}
				onclick={() => keys.set({ hints: false })}
			>
				Hidden
			</button>
		</div>
		<p>
			The keys for each place are named beside it in the list of places and in the overview, and a
			tool’s keys are in its title when the pointer rests on it. They’re drawn only on a computer,
			where the pointer can rest on things and there is room for them.
		</p>
		<p class="small muted">
			After the first of two keys (G, to go somewhere), a strip at the foot of the window says what
			each next key does, unless the second comes straight away.
		</p>
	</section>

	{#each GROUPS as group (group.id)}
		<section class="card" aria-labelledby="group-{group.id}">
			<div class="head">
				<h2 id="group-{group.id}">{group.name}</h2>
				<p class="small muted">{group.about}</p>
			</div>
			<div class="rows" data-off={keys.prefs.mode === 'off' || undefined}>
				{#each ACTIONS.filter((action) => action.group === group.id) as action (action.id)}
					<ShortcutRow {action} />
				{/each}
			</div>
		</section>
	{/each}

	<section class="card" aria-labelledby="pages-title">
		<h2 id="pages-title">Keys a page keeps for itself</h2>
		<p>
			These belong to the page they are on and can’t be changed here. While that page is open, a
			shortcut that starts with one of them waits for another page.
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
	</section>

	<section class="card" aria-labelledby="reset-title">
		<h2 id="reset-title">Start again</h2>
		<p>Every shortcut back to the keys the site gives it, all of them on, with hints.</p>
		<div class="row">
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={!anyChanged}
				onclick={() => keys.resetAll()}
			>
				Reset all
			</button>
			<a class="btn" data-size="small" data-kind="quiet" href={resolve('/settings')}>
				Back to Settings
			</a>
		</div>
	</section>
</div>

<style>
	.page {
		display: grid;
		gap: 20px;
		width: min(760px, calc(100% - 2 * var(--page-edge)));
		margin: 0 auto;
		padding: calc(40px + var(--inset-top)) 0 calc(64px + var(--dock-space));
	}

	.intro {
		display: grid;
		gap: 6px;
	}

	.kicker {
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-tertiary);
	}

	h1 {
		font-size: 2.4rem;
	}

	.lede {
		font-size: 1.1rem;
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

	.card {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	h2 {
		font-size: 1.15rem;
	}

	.head {
		display: grid;
		gap: 2px;
	}

	.modes {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		max-width: 420px;
	}

	.hints {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 4px;
		max-width: 280px;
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

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
