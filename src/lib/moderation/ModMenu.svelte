<script lang="ts">
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { uriOfId } from '#lib/atproto/addresses.ts';
	import { HOST } from '#lib/atproto/config.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Author } from '#lib/data/types.ts';
	import {
		PIN_SPANS,
		pinLine,
		pinnedWhere,
		pinOnOf,
		untilOf,
		type PinFor
	} from '#lib/talk/pins.ts';

	/**
	 * The menu on something written in the rooms (a line in the chat, a
	 * thread, a reply, a poll): Copy link, where it has an address of its own
	 * (`link`), for any member; Report, for any member but the one who wrote
	 * it; and Hide, for an admin or moderator whose roles let them label in
	 * the rooms. With none of those, there is no button.
	 *
	 * The link copied is the whole address, on the origin the page is open
	 * at. Put into a line of chat or a forum post, it is drawn as the place
	 * it goes to (src/lib/talk/spots.ts).
	 *
	 * Where it is `pinnable` (a line in the chat, a thread, a reply to a
	 * thread, a poll), the same people get Pin, which asks how long for: an hour, a
	 * day, a week, until it is unpinned, or until a time they choose. On
	 * something pinned it offers Unpin, and Change how long.
	 *
	 * Something in the group's redth.at community (src/lib/redthat/) gives its
	 * `uri` in the space, since it isn't in the rooms; it can be reported and
	 * hidden, not pinned. What someone wrote there themself also has Delete
	 * (`remove`), which asks once more in the menu before it does it.
	 *
	 * Hiding and pinning are done as the group. Someone not signed in as the
	 * group yet is told so in the menu, and sent to sign in as it; it is done
	 * once they are back (src/lib/atproto/moderation.svelte.ts).
	 */
	let {
		collection,
		id,
		by,
		what,
		link,
		pinnable = false,
		uri: given,
		remove,
		class: extra = ''
	}: {
		/** The collection it is in (COLLECTIONS in src/lib/atproto/config.ts). */
		collection: string;
		/** Its id in the rooms, `repo/rkey`. */
		id: string;
		by: Author;
		/** What to call it, for the report form and for a screen reader: "this line", "this reply". */
		what: string;
		/** Its address on the site (`/chat#line-…`), for Copy link; without one, there is none. */
		link?: string;
		/** Whether it can be pinned where it is shown. */
		pinnable?: boolean;
		/** Its address, where it is not in the rooms: in the redth.at community. */
		uri?: string;
		/** Delete it, where whoever is reading wrote it and may; without this, there is no Delete. */
		remove?: () => unknown;
		class?: string;
	} = $props();

	/** What the group does, once someone not signed in as it is back from signing in. */
	type Act = { act: 'hide' } | { act: 'pin'; for: PinFor } | { act: 'unpin' };

	const uid = $props.id();
	let menu = $state<HTMLElement>();
	/**
	 * What the menu shows: its list, the lengths to pin for, that it means signing in as the group
	 * first, or whether to delete it after all.
	 */
	let view = $state<'list' | 'pin' | 'asking' | 'deleting'>('list');
	/** What signing in as the group is for, while the menu says so. */
	let asking = $state.raw<Act | null>(null);
	/** The time typed for "Until a time…", while it is open. */
	let choosing = $state(false);
	let until = $state('');

	const uri = $derived(given ?? uriOfId(collection, id));
	const mine = $derived(by.id === store.me?.id);
	const canReport = $derived(!!store.me && !mine);
	const canHide = $derived(moderation.powers.hide);
	const canPin = $derived(pinnable && moderation.canPin && !!uri && !!pinOnOf(uri));
	const pinned = $derived(
		canPin ? (store.shared?.pins.find((pin) => pin.uri === uri) ?? null) : null
	);
	const host = new URL(HOST.origin).host;
	const groupName = $derived(group.face?.displayName ?? 'the group');

	/** The time typed, as milliseconds: NaN until it is one, or when it has gone. */
	const untilAt = $derived(until ? new Date(until).getTime() : Number.NaN);
	const untilBad = $derived(until !== '' && !(untilAt > clock.now));

	/** The earliest time to offer: the next minute, local time, as the field writes it. */
	const soonest = $derived.by(() => {
		const at = new Date(clock.now + 60_000);
		at.setSeconds(0, 0);
		return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
	});

	/** Whether the link was just copied, or could not be, while the menu says so. */
	let copied = $state<'yes' | 'no' | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	/** Copy the link, say so for a moment, and put the menu away. */
	async function copyLink() {
		if (!link) return;
		clearTimeout(copiedTimer);
		try {
			await navigator.clipboard.writeText(new URL(link, location.href).href);
			copied = 'yes';
		} catch {
			copied = 'no';
		}
		copiedTimer = setTimeout(() => {
			if (copied === 'yes') menu?.hidePopover();
			copied = null;
		}, 900);
	}

	function report() {
		if (!uri) return;
		menu?.hidePopover();
		moderation.report({ subject: uri, what, by: by.name });
	}

	/** The menu is put away first, since what it is on is about to go, and the menu with it. */
	function forget() {
		menu?.hidePopover();
		remove?.();
	}

	/** Do it as the group; or, not signed in as it yet, say that first, then go to sign in. */
	async function act(todo: Act) {
		if (!uri) return;
		if (!moderation.asGroup && view !== 'asking') {
			asking = todo;
			view = 'asking';
			return;
		}
		// Signed in as the group, this is done here and now; otherwise it goes to sign in first.
		const ok =
			todo.act === 'hide'
				? await moderation.hide(uri)
				: todo.act === 'pin'
					? await moderation.pin(uri, todo.for)
					: await moderation.unpin(uri);
		if (ok) menu?.hidePopover();
	}

	function pinUntil(event: SubmitEvent) {
		event.preventDefault();
		if (untilBad || !Number.isFinite(untilAt)) return;
		void act({ act: 'pin', for: { kind: 'until', at: untilAt } });
	}

	/** What the group does, in the words for "it's … once you're back here". */
	const DONE = { hide: 'hidden', pin: 'pinned', unpin: 'unpinned' } as const;
	const DOING = { hide: 'Hiding', pin: 'Pinning', unpin: 'Unpinning' } as const;
</script>

{#if uri && ((link && store.me) || canReport || canHide || canPin || remove)}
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
			if ((event as ToggleEvent).newState === 'open') {
				view = 'list';
				asking = null;
				choosing = false;
				until = '';
				copied = null;
			}
		}}
	>
		{#if view === 'asking' && asking}
			<p>
				{DOING[asking.act]} is done as {groupName}. You’ll sign in as the group at {host}, and it’s
				{DONE[asking.act]} once you’re back here.
			</p>
			<button type="button" disabled={moderation.busy} onclick={() => asking && act(asking)}>
				Sign in as the group
			</button>
			<button type="button" onclick={() => (view = 'list')}>Not now</button>
		{:else if view === 'deleting'}
			<p>Delete {what}? It can’t be brought back.</p>
			<button type="button" class="danger" onclick={forget}>Delete it for good</button>
			<button type="button" onclick={() => (view = 'list')}>Keep it</button>
		{:else if view === 'pin' && uri}
			<p class="head">
				Pin {what}
				{pinnedWhere(pinOnOf(uri) ?? 'message')}{#if pinned}<span class="muted">
						. {pinLine(pinned, clock.now)} now.
					</span>{/if}
			</p>
			{#each PIN_SPANS as span (span.label)}
				<button
					type="button"
					disabled={moderation.busy}
					onclick={() => act({ act: 'pin', for: span.for })}
				>
					{span.label}
				</button>
			{/each}
			{#if choosing}
				<form class="until" onsubmit={pinUntil}>
					<label class="sr-only" for="{uid}-until">Pinned until</label>
					<input
						id="{uid}-until"
						class="field"
						type="datetime-local"
						min={soonest}
						required
						aria-invalid={untilBad}
						bind:value={until}
					/>
					{#if untilBad}<span class="small bad">That time has already gone.</span>{/if}
					<button
						class="btn"
						data-kind="primary"
						data-size="small"
						type="submit"
						disabled={moderation.busy || !until || untilBad}
					>
						Pin
					</button>
				</form>
			{:else}
				<button type="button" aria-expanded="false" onclick={() => (choosing = true)}>
					Until a time…
				</button>
			{/if}
			<button type="button" class="back" onclick={() => (view = 'list')}>Back</button>
		{:else}
			{#if link && store.me}
				<button type="button" onclick={copyLink}>
					{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Could not copy' : 'Copy link'}
				</button>
				<span class="sr-only" aria-live="polite">
					{copied === 'yes' ? 'Link copied' : copied === 'no' ? 'The link could not be copied' : ''}
				</span>
			{/if}
			{#if canReport}
				<button type="button" aria-haspopup="dialog" onclick={report}>Report…</button>
			{/if}
			{#if canPin}
				{#if pinned}
					<button type="button" disabled={moderation.busy} onclick={() => act({ act: 'unpin' })}>
						{moderation.asGroup ? 'Unpin' : 'Unpin…'}
					</button>
					<button type="button" onclick={() => (view = 'pin')}>Change how long…</button>
				{:else}
					<button type="button" onclick={() => (view = 'pin')}>Pin…</button>
				{/if}
			{/if}
			{#if canHide}
				<button
					type="button"
					class="danger"
					disabled={moderation.busy}
					onclick={() => act({ act: 'hide' })}
				>
					{moderation.asGroup ? 'Hide for everyone' : 'Hide for everyone…'}
				</button>
			{/if}
			{#if remove}
				<button type="button" class="danger" onclick={() => (view = 'deleting')}>Delete…</button>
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
		margin: 0;
		padding: 8px 10px 6px;
		font-size: 0.92rem;
	}

	/* What is being pinned, over the lengths to pin it for. */
	.menu .head {
		padding-bottom: 4px;
		font-weight: 600;
	}

	.menu .head .muted {
		font-weight: 400;
	}

	.menu .back {
		color: var(--text-secondary);
	}

	/* "Until a time…", opened: the time, and the button that pins it until then. */
	.until {
		display: grid;
		gap: 6px;
		justify-items: start;
		max-width: 260px;
		padding: 4px 10px 8px;
	}

	.until .field {
		width: 100%;
	}

	.until .btn {
		padding-inline: 12px;
	}

	.bad {
		color: var(--danger);
	}

	@media (max-width: 760px) {
		.more {
			width: 36px;
			height: 32px;
		}
	}
</style>
