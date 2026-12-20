<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, FindBox in
  src/components/explore/network/NetworkView.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Find an account by its handle: the matches drop down under the field,
  most linked first, and the map fades everything else back as you type.
  Arrow keys move through them and Enter opens one, which also brings it
  to the middle of the map.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { fmt } from '#lib/map/format.ts';
	import { fades } from '#lib/ui/fades.ts';

	/** How many matches the list shows. */
	const FOUND = 8;

	let {
		query,
		onQuery,
		matches,
		rowFor,
		onChoose,
		onPreview
	}: {
		query: string;
		onQuery: (q: string) => void;
		matches: number[];
		rowFor: (pos: number) => { handle: string; sub: string };
		onChoose: (pos: number) => void;
		onPreview: (pos: number) => void;
	} = $props();

	const listId = $props.id();
	let at = $state(0);
	let open = $state(false);

	const shown = $derived(matches.slice(0, FOUND));
	const active = $derived(Math.min(at, shown.length - 1));
	const searching = $derived(query.trim().length > 0);
	const expanded = $derived(open && searching && shown.length > 0);

	const move = (to: number) => {
		at = to;
		onPreview(shown[to] ?? -1);
	};
	const choose = (pos: number) => {
		open = false;
		onPreview(-1);
		onChoose(pos);
	};
	const onkeydown = (e: KeyboardEvent) => {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			if (!shown.length) return;
			e.preventDefault();
			open = true;
			move((active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (shown.length) choose(shown[Math.max(0, active)]);
		} else if (e.key === 'Escape' && query) {
			// Clears the search first; a second Esc goes on to the map.
			e.stopPropagation();
			onQuery('');
			onPreview(-1);
		}
	};
</script>

<div class="nx-find">
	<div class="field nx-search" data-active={searching ? '' : undefined}>
		<span class="nx-search-icon"><Icon name="search" size={14} /></span>
		<input
			type="search"
			role="combobox"
			aria-expanded={expanded}
			aria-controls={listId}
			aria-autocomplete="list"
			aria-activedescendant={expanded ? `${listId}-${active}` : undefined}
			value={query}
			placeholder="Find an account"
			aria-label="Find an account in the graph by its handle"
			autocomplete="off"
			autocapitalize="none"
			autocorrect="off"
			spellcheck="false"
			oninput={(e) => {
				onQuery(e.currentTarget.value);
				at = 0;
				open = true;
			}}
			onfocus={() => (open = true)}
			onblur={() => {
				open = false;
				onPreview(-1);
			}}
			{onkeydown}
		/>
		{#if searching}
			<span class="mono nx-search-count" role="status" aria-live="polite">
				{matches.length ? `${fmt(matches.length)} found` : 'No matches'}
			</span>
		{/if}
	</div>
	<div class="card nx-pop" hidden={!expanded}>
		<ul id={listId} class="nx-pop-list" {@attach fades} role="listbox" aria-label="Accounts found">
			{#if expanded}
				{#each shown as pos, i (pos)}
					{const row = $derived(rowFor(pos))}
					<!-- The field keeps the focus and the keyboard: the options are picked from it with the arrow keys and Enter. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{listId}-{i}"
						role="option"
						aria-selected={i === active}
						class="nx-person nx-option"
						onpointerdown={(e) => e.preventDefault()}
						onpointerenter={() => move(i)}
						onclick={() => choose(pos)}
					>
						<span class="nx-person-face" aria-hidden="true">
							{row.handle.slice(0, 1).toUpperCase()}
						</span>
						<span class="nx-person-names">
							<span class="nx-person-name">{row.handle}</span>
							<span class="nx-person-sub">{row.sub}</span>
						</span>
					</li>
				{/each}
			{/if}
		</ul>
		{#if matches.length > FOUND}
			<p class="nx-pop-note">
				{fmt(matches.length - FOUND)} more: keep typing to narrow them down.
			</p>
		{/if}
	</div>
</div>
