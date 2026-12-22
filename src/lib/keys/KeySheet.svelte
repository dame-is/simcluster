<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { fades } from '#lib/ui/fades.ts';
	import { ACTIONS, GROUPS } from './actions.ts';
	import Kbd from './Kbd.svelte';
	import { keys } from './keys.svelte.ts';

	/**
	 * The list of keyboard shortcuts, over the page: ? opens it and closes it
	 * again. It lists the shortcuts that are on, with the keys they have in
	 * this browser, and then the keys the page that is open keeps for itself.
	 * They are changed in Settings (src/routes/settings/shortcuts). The heading
	 * stays put, and the list scrolls under it, fading where there is more
	 * (src/lib/ui/fades.ts).
	 */

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let downOnVeil = false;

	/** Each group, with the shortcuts in it that have keys that are on. */
	const groups = $derived(
		GROUPS.map((group) => ({
			...group,
			rows: ACTIONS.filter((action) => action.group === group.id)
				.map((action) => ({
					action,
					bindings: keys.live.filter((b) => b.id === action.id).map((b) => b.binding)
				}))
				.filter((row) => row.bindings.length)
		})).filter((group) => group.rows.length)
	);

	$effect(() => {
		if (!dialog) return;
		if (keys.sheet && !dialog.open) dialog.showModal();
		else if (!keys.sheet && dialog.open) dialog.close();
	});

	const close = () => keys.hideSheet();
	afterNavigate(close);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="keys-sheet drop"
	aria-labelledby="{uid}-title"
	bind:this={dialog}
	onclose={close}
	onpointerdown={(event) => (downOnVeil = event.target === event.currentTarget)}
	onclick={(event) => {
		if (downOnVeil && event.target === event.currentTarget) close();
	}}
>
	<header class="head">
		<h2 id="{uid}-title">Keyboard shortcuts</h2>
		<button class="btn shut" data-kind="quiet" data-size="small" type="button" onclick={close}>
			<span class="mono" aria-hidden="true">esc</span>
			<span class="sr-only">Close</span>
		</button>
	</header>

	<div class="body" {@attach fades}>
		{#if keys.prefs.mode === 'off'}
			<p class="note">
				Shortcuts are turned off in this browser.
				<a href={resolve('/settings/shortcuts')} onclick={close}>Turn them on</a>
			</p>
		{:else}
			{#if keys.prefs.mode === 'held'}
				<p class="note small">
					Only shortcuts held with {keys.platform === 'mac' ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'} are on, so
					letters and signs by themselves do nothing.
				</p>
			{/if}
			{#each groups as group (group.id)}
				<section class="group" data-group={group.id} aria-labelledby="{uid}-{group.id}">
					<h3 id="{uid}-{group.id}">{group.name}</h3>
					{#if group.id === 'go'}<p class="small muted about">{group.about}</p>{/if}
					<dl>
						{#each group.rows as { action, bindings } (action.id)}
							<div class="row" data-kept={bindings.every((b) => keys.keptBy(b)) || undefined}>
								<dt>{action.name}</dt>
								<dd>
									{#each bindings as binding (binding)}
										<Kbd {binding} spoken />
									{/each}
								</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/each}
		{/if}

		{#each keys.claimed as page (page.id)}
			{const off = $derived(!keys.letters && page.letters)}
			<section class="group" aria-labelledby="{uid}-page-{page.id}">
				<h3 id="{uid}-page-{page.id}">{page.where}</h3>
				<p class="small muted about">
					{#if off}
						Its letters and signs are off too, with the site’s. The rest still work.
					{:else if page.focused}
						Once it has been pressed or tabbed to. The page keeps these, so shortcuts with the same
						keys wait for another page.
					{:else}
						The page keeps these, so shortcuts with the same keys wait for another page.
					{/if}
				</p>
				<dl>
					{#each page.keys as line (line.does)}
						<div class="row">
							<dt>{line.does}</dt>
							<dd>
								{#each line.keys as binding (binding)}
									<Kbd {binding} spoken />
								{/each}
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/each}
	</div>

	<footer class="foot">
		<a class="btn" data-size="small" href={resolve('/settings/shortcuts')} onclick={close}>
			Change shortcuts
		</a>
		<button
			class="btn"
			data-size="small"
			data-kind="quiet"
			type="button"
			aria-pressed={keys.prefs.hints}
			onclick={() => keys.set({ hints: !keys.prefs.hints })}
		>
			Hints beside places and tools
		</button>
	</footer>
</dialog>

<style>
	.keys-sheet {
		width: min(820px, calc(100vw - 32px));
		max-width: none;
		max-height: min(760px, calc(100dvh - 2 * 6dvh));
		margin: 6dvh auto auto;
		padding: 0;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.keys-sheet[open] {
		display: flex;
		flex-direction: column;
	}

	.keys-sheet::backdrop {
		background: var(--veil);
	}

	.head {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 12px 12px 20px;
		border-bottom: 1px solid var(--border-medium);
	}

	h2 {
		font-size: 1.15rem;
	}

	.shut {
		color: var(--text-tertiary);
	}

	/*
	 * Two columns: the shortcuts that work anywhere down the left, the places
	 * down the right, and what the page keeps for itself under them.
	 */
	.body {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-content: start;
		gap: 20px 32px;
		min-height: 0;
		padding: 16px 20px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.note {
		grid-column: 1 / -1;
		color: var(--text-secondary);
	}

	.group {
		display: grid;
		align-content: start;
		gap: 4px;
		min-width: 0;
	}

	.group[data-group='go'] {
		grid-row: span 2;
	}

	h3 {
		margin: 0 0 2px;
	}

	.about {
		margin-bottom: 4px;
	}

	dl {
		display: grid;
		gap: 1px;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 30px;
		padding: 2px 0;
		border-bottom: 1px solid var(--border-subtle);
	}

	.row[data-kept] {
		opacity: 0.5;
	}

	dt {
		min-width: 0;
		font-size: 0.9rem;
		font-weight: 600;
	}

	dd {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 6px;
	}

	.foot {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		padding: 10px 20px;
		background: var(--bg-secondary);
		border-top: 1px solid var(--border-medium);
	}

	/* A phone with a keyboard: one column, a sheet from the top of the screen like the overview. */
	@media (max-width: 760px) {
		.keys-sheet {
			position: fixed;
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--inset-top) - 2 * var(--dock-gap));
			margin: 0;
			border-radius: var(--radius-dock);
		}

		.body {
			grid-template-columns: minmax(0, 1fr);
		}

		.group[data-group='go'] {
			grid-row: auto;
		}
	}
</style>
