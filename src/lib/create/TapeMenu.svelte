<!--
  The "…" under one of a member's own tapes, in the sheet of them
  (./Shelf.svelte) on the music board in Create: the things done to a tape
  less often than opening it. Make a copy, Copy link, going back to the
  saved one where the tape was changed here since, and Delete, which asks
  first.

  The link to a saved tape is its address on the group's shelf, which says
  who it is by. A tape that is not saved, or was changed since, has no such
  address, so its link holds the whole tape as it is here (./link.ts). That
  link is written out as the menu opens, so that Copy link can copy it at
  the press: some browsers refuse to copy after a wait.

  It is made as the site's other "…" is (src/lib/moderation/ModMenu.svelte),
  a popover under its button, and that one is what a tape on the group's
  shelf has.
-->
<script lang="ts">
	import { groupShelf } from './group.svelte.ts';
	import { shelfHref, type Mine } from './group.ts';
	import { studio } from './studio.svelte.ts';

	/** `ondone` is called when what was chosen leaves the sheet behind: a copy is on the board. */
	let { one, ondone }: { one: Mine; ondone: () => void } = $props();

	const uid = $props.id();
	let menu = $state<HTMLElement>();
	let view = $state<'list' | 'reverting' | 'deleting'>('list');
	let href = $state('');
	let copied = $state<'yes' | 'no' | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const name = $derived(one.tape.name);

	function opened() {
		view = 'list';
		copied = null;
		href = '';
		if (one.entry && one.kept === 'saved') {
			href = new URL(shelfHref(one.entry.id), location.href).href;
			return;
		}
		const tape = one.tape;
		void studio.link(tape).then(
			(link) => tape === one.tape && (href = link),
			() => {}
		);
	}

	async function copyLink() {
		clearTimeout(copiedTimer);
		try {
			await navigator.clipboard.writeText(href);
			copied = 'yes';
		} catch {
			copied = 'no';
		}
		copiedTimer = setTimeout(() => {
			if (copied === 'yes') menu?.hidePopover();
			copied = null;
		}, 900);
	}

	function copy() {
		menu?.hidePopover();
		// A copy of one that is only on the shelf says it was made from that one.
		studio.copy(one.local || !one.entry ? one.tape : { ...one.tape, shelved: one.entry.id });
		ondone();
	}

	function revert() {
		menu?.hidePopover();
		if (one.entry) studio.revert(one.entry);
	}

	/** The menu is put away first, since what it is on is about to go, and the menu with it. */
	function forget() {
		menu?.hidePopover();
		groupShelf.remove(one);
	}
</script>

<button
	class="more"
	type="button"
	popovertarget="{uid}-menu"
	title="More"
	aria-label="More for “{name}”"
>
	<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
		<circle cx="5" cy="10" r="1.4" fill="currentColor" />
		<circle cx="10" cy="10" r="1.4" fill="currentColor" />
		<circle cx="15" cy="10" r="1.4" fill="currentColor" />
	</svg>
</button>
<div
	id="{uid}-menu"
	class="menu"
	popover
	bind:this={menu}
	onbeforetoggle={(event) => {
		// Asked afresh each time it opens. Not as it closes: it would change its words while it rolled up.
		if ((event as ToggleEvent).newState === 'open') opened();
	}}
>
	{#if view === 'deleting'}
		<p>
			Delete “{name}”?
			{one.entry ? 'It comes off the group’s shelf, and' : 'It was never saved, so it'} can’t be brought
			back.
		</p>
		<button type="button" class="danger" onclick={forget}>Delete it for good</button>
		<button type="button" onclick={() => (view = 'list')}>Keep it</button>
	{:else if view === 'reverting'}
		<p>Drop what was changed here since “{name}” was saved?</p>
		<button type="button" class="danger" onclick={revert}>Drop the changes</button>
		<button type="button" onclick={() => (view = 'list')}>Keep them</button>
	{:else}
		<button type="button" onclick={copy}>Make a copy</button>
		<button type="button" disabled={!href} onclick={copyLink}>
			{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Could not copy' : 'Copy link'}
		</button>
		<span class="sr-only" aria-live="polite">
			{copied === 'yes' ? 'Link copied' : copied === 'no' ? 'The link could not be copied' : ''}
		</span>
		{#if one.kept === 'changed'}
			<button type="button" onclick={() => (view = 'reverting')}>Back to the saved one…</button>
		{/if}
		<button type="button" class="danger" onclick={() => (view = 'deleting')}>Delete…</button>
	{/if}
</div>

<style>
	.more {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 28px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	.more:hover,
	.more:focus-visible,
	.more:has(+ .menu:popover-open) {
		color: var(--text-primary);
		background: var(--bg-secondary);
		border-color: var(--border-strong);
	}

	/*
	 * Under the button where the browser can place it there, or over it when there is no room under;
	 * in the middle of the window where it can't.
	 */
	.menu {
		inset: 0;
		width: max-content;
		height: max-content;
		min-width: 180px;
		padding: 6px;
		margin: auto;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	@supports (position-area: bottom) {
		.menu {
			inset: auto;
			margin: 4px 0 0;
			position-area: bottom span-left;
			position-try-fallbacks: flip-block;
		}
	}

	.menu {
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: menu-shut var(--motion-quick) var(--ease-exit) both;
	}

	.menu:popover-open {
		display: grid;
		animation: menu-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes menu-open {
		from {
			clip-path: inset(-24px -24px 100% -24px);
		}

		to {
			clip-path: inset(-24px);
		}
	}

	@keyframes menu-shut {
		from {
			clip-path: inset(-24px);
			opacity: 1;
		}

		to {
			clip-path: inset(-24px -24px 100% -24px);
			opacity: 0.3;
		}
	}

	.menu > button {
		display: block;
		padding: 8px 10px;
		font: inherit;
		font-size: 0.92rem;
		color: var(--text-primary);
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.menu > button:hover:not(:disabled) {
		background: var(--bg-secondary);
	}

	.menu > button:disabled {
		cursor: default;
		opacity: 0.6;
	}

	.menu .danger {
		color: var(--danger);
	}

	.menu p {
		max-width: 260px;
		padding: 8px 10px 6px;
		margin: 0;
		font-size: 0.92rem;
	}

	@media (max-width: 760px) {
		.more {
			width: 40px;
			height: 34px;
		}

		.menu > button {
			padding-block: 11px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.more {
			transition: none;
		}

		.menu,
		.menu:popover-open {
			animation: none;
		}
	}
</style>
