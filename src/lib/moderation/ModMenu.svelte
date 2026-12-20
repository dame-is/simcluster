<script lang="ts">
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { uriOfId } from '#lib/atproto/addresses.ts';
	import { HOST } from '#lib/atproto/config.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Author } from '#lib/data/types.ts';

	/**
	 * The menu on something written in the rooms (a line in the chat, a
	 * thread, a reply): Report, for any member but the one who wrote it, and
	 * Hide, for an admin or moderator whose roles let them label in the rooms.
	 * Nobody else gets the button.
	 *
	 * Hiding is done as the group. Someone not signed in as the group yet is
	 * told so in the menu, and sent to sign in as it; it is hidden once they
	 * are back (src/lib/atproto/moderation.svelte.ts).
	 */
	let {
		collection,
		id,
		by,
		what,
		class: extra = ''
	}: {
		/** The collection it is in (COLLECTIONS in src/lib/atproto/config.ts). */
		collection: string;
		/** Its id in the rooms, `repo/rkey`. */
		id: string;
		by: Author;
		/** What to call it, for the report form and for a screen reader: "this line", "this reply". */
		what: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	let menu = $state<HTMLElement>();
	/** Whether the menu is saying that hiding means signing in as the group first. */
	let asking = $state(false);

	const uri = $derived(uriOfId(collection, id));
	const mine = $derived(by.id === store.me?.id);
	const canReport = $derived(!!store.me && !mine);
	const canHide = $derived(moderation.powers.hide);
	const host = new URL(HOST.origin).host;

	function report() {
		if (!uri) return;
		menu?.hidePopover();
		moderation.report({ subject: uri, what, by: by.name });
	}

	async function hide() {
		if (!uri) return;
		if (!moderation.asGroup && !asking) {
			asking = true;
			return;
		}
		// Signed in as the group, this hides it here and now; otherwise it goes to sign in first.
		if (await moderation.hide(uri)) menu?.hidePopover();
	}
</script>

{#if uri && (canReport || canHide)}
	<button
		class="more {extra}"
		type="button"
		popovertarget="{uid}-mod"
		title="More"
		aria-label="More about {what}"
	>
		<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
			<circle cx="5" cy="10" r="1.4" fill="currentColor" />
			<circle cx="10" cy="10" r="1.4" fill="currentColor" />
			<circle cx="15" cy="10" r="1.4" fill="currentColor" />
		</svg>
	</button>
	<div
		id="{uid}-mod"
		class="menu"
		popover
		bind:this={menu}
		onbeforetoggle={(event) => {
			// Asked afresh each time it opens. Not as it closes: it would change its words while it rolled up.
			if ((event as ToggleEvent).newState === 'open') asking = false;
		}}
	>
		{#if asking}
			<p>
				Hiding is done as {group.face?.displayName ?? 'the group'}. You’ll sign in as the group at {host},
				and it’s hidden once you’re back here.
			</p>
			<button type="button" disabled={moderation.busy} onclick={hide}>Sign in as the group</button>
			<button type="button" onclick={() => (asking = false)}>Not now</button>
		{:else}
			{#if canReport}
				<button type="button" aria-haspopup="dialog" onclick={report}>Report…</button>
			{/if}
			{#if canHide}
				<button type="button" class="danger" disabled={moderation.busy} onclick={hide}>
					{moderation.asGroup ? 'Hide for everyone' : 'Hide for everyone…'}
				</button>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.more {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 24px;
		padding: 0;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.more:hover,
	.more:focus-visible,
	.more:has(+ .menu:popover-open) {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	/* Under the button where the browser can place it there; in the middle of the window where it can't. */
	.menu {
		inset: 0;
		width: max-content;
		height: max-content;
		margin: auto;
		padding: 6px;
		min-width: 180px;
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
		}
	}

	/* It unrolls downward from the button and rolls back up, quicker, as the Feed's menu does. */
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

	.menu button {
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

	.menu button:hover:not(:disabled) {
		background: var(--bg-secondary);
	}

	.menu button:disabled {
		cursor: default;
		opacity: 0.6;
	}

	.menu .danger {
		color: var(--danger);
	}

	.menu p {
		max-width: 260px;
		margin: 0;
		padding: 8px 10px 6px;
		font-size: 0.92rem;
	}

	@media (max-width: 760px) {
		.more {
			width: 36px;
			height: 32px;
		}
	}
</style>
