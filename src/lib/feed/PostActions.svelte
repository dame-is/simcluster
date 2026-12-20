<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { canStillEdit } from '#lib/bluesky/edit-window.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { actions } from './actions.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { blueskyPost, bskyAppPost } from './links.ts';
	import { overlay } from './overlay.svelte.ts';
	import type { PostView } from './types.ts';

	/**
	 * Reply, repost, quote and like, with their counts, and a menu for
	 * opening the post on Bluesky or copying its address, and on the
	 * person's own posts for editing or deleting it. Signed out, pressing one
	 * brings up the sign-in box; with a sign-in from before the Feed, repost
	 * and like bring up the box to sign in again, and with one that left
	 * liking out, the box to allow it. Reply, quote and edit open
	 * the composer, which asks for the posting permission itself if the
	 * sign-in lacks it.
	 */
	let { view }: { view: PostView } = $props();

	const uid = $props.id();
	let copied = $state(false);
	let menu = $state<HTMLElement>();
	/** Whether the menu is asking if the post should really go. */
	let confirming = $state(false);

	const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
	const n = (value: number | undefined) => (value ? compact.format(value) : '');

	const liked = $derived(!!view.viewer?.like);
	const reposted = $derived(!!view.viewer?.repost);
	const closed = $derived(!!view.viewer?.replyDisabled);
	const unquotable = $derived(!!view.viewer?.embeddingDisabled);
	const mine = $derived(account.status === 'in' && view.author.did === account.did);
	/** Bluesky shows one edit, within five minutes of the post going up (edit-window.ts). */
	const editable = $derived(
		mine && !view.editedAt && canStillEdit(view.indexedAt || view.record.createdAt, clock.now)
	);
	const deleting = $derived(actions.busy.has(`delete ${view.uri}`));

	function reply() {
		if (actions.standing === 'out') overlay.askToSignIn('reply');
		else composer.reply(view.uri);
	}

	function quote() {
		if (actions.standing === 'out') overlay.askToSignIn('quote posts');
		else composer.quote(view.uri);
	}

	function edit() {
		menu?.hidePopover();
		composer.edit(view.uri);
	}

	async function remove() {
		if (await actions.deletePost(view)) menu?.hidePopover();
	}

	/** Whether the person can do this from here; if not, ask them to sign in (again). */
	function ready(doing: string): boolean {
		if (actions.standing === 'ok') return true;
		overlay.askToSignIn(doing);
		return false;
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(bskyAppPost(view.uri));
			copied = true;
			setTimeout(() => (copied = false), 1600);
		} catch {
			// The menu still has the link itself.
		}
	}
</script>

<div class="actions" role="group" aria-label="Reply, repost, quote and like">
	<button
		class="act"
		type="button"
		aria-haspopup="dialog"
		disabled={closed}
		title={closed ? 'Replies are closed on this post' : 'Reply'}
		onclick={reply}
	>
		<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
			<path
				d="M3.5 4.5h13v9h-7l-4 3v-3h-2z"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linejoin="round"
			/>
		</svg>
		<span class="mono">{n(view.replyCount)}</span>
		<span class="sr-only">{view.replyCount ?? 0} replies. Reply</span>
	</button>

	<button
		class="act"
		type="button"
		aria-pressed={reposted}
		data-on={reposted || undefined}
		disabled={actions.busy.has(`repost ${view.uri}`)}
		title={reposted ? 'Undo repost' : 'Repost'}
		onclick={() => ready('repost') && actions.toggleRepost(view)}
	>
		<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
			<path
				d="M5 8V6.5h9.5M12 4l2.5 2.5L12 9M15 12v1.5H5.5M8 16l-2.5-2.5L8 11"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		<span class="mono">{n(view.repostCount)}</span>
		<span class="sr-only">{view.repostCount ?? 0} reposts</span>
	</button>

	<button
		class="act"
		type="button"
		aria-haspopup="dialog"
		disabled={unquotable}
		title={unquotable ? 'Its author has turned quoting off' : 'Quote'}
		onclick={quote}
	>
		<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
			<path
				d="M8.5 6C6.3 6.7 5 8.3 5 10.5V14h3.5v-3.5H5M15 6c-2.2.7-3.5 2.3-3.5 4.5V14H15v-3.5h-3.5"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
		<span class="mono">{n(view.quoteCount)}</span>
		<span class="sr-only">{view.quoteCount ?? 0} quotes. Quote</span>
	</button>

	<button
		class="act"
		type="button"
		aria-pressed={liked}
		data-on={liked || undefined}
		disabled={actions.busy.has(`like ${view.uri}`)}
		title={liked ? 'Unlike' : 'Like'}
		onclick={() => ready('like posts') && actions.toggleLike(view)}
	>
		<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
			<path
				d="M10 16.2s-6-3.6-6-8A3.3 3.3 0 0 1 10 6a3.3 3.3 0 0 1 6 2.2c0 4.4-6 8-6 8z"
				fill={liked ? 'currentColor' : 'none'}
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linejoin="round"
			/>
		</svg>
		<span class="mono">{n(view.likeCount)}</span>
		<span class="sr-only">{view.likeCount ?? 0} likes</span>
	</button>

	<button class="act more" type="button" popovertarget="{uid}-more" title="More">
		<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
			<circle cx="5" cy="10" r="1.4" fill="currentColor" />
			<circle cx="10" cy="10" r="1.4" fill="currentColor" />
			<circle cx="15" cy="10" r="1.4" fill="currentColor" />
		</svg>
		<span class="sr-only">More</span>
	</button>
	<div
		id="{uid}-more"
		class="menu"
		popover
		bind:this={menu}
		onbeforetoggle={(event) => {
			// Asked afresh each time it opens. Not as it closes: it would change its words while it rolled up.
			if ((event as ToggleEvent).newState === 'open') confirming = false;
		}}
	>
		{#if confirming && account.posting === 'no'}
			<p>Deleting a post needs the site to be allowed to post for you.</p>
			<button type="button" disabled={account.busy} onclick={() => account.allowPosting()}>
				{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
			</button>
			<button type="button" onclick={() => (confirming = false)}>Not now</button>
		{:else if confirming}
			<p>Delete this post? It goes from Bluesky too.</p>
			<button type="button" class="danger" disabled={deleting} onclick={remove}>
				{deleting ? 'Deleting…' : 'Delete it'}
			</button>
			<button type="button" disabled={deleting} onclick={() => (confirming = false)}>
				Keep it
			</button>
		{:else}
			<a href={blueskyPost(view.uri)} rel="noopener noreferrer" target="_blank">
				Open {client.inApp}
			</a>
			<button type="button" onclick={copy}>{copied ? 'Copied' : 'Copy the link'}</button>
			{#if editable}
				<button type="button" aria-haspopup="dialog" onclick={edit}>Edit</button>
			{/if}
			{#if mine}
				<button type="button" class="danger" onclick={() => (confirming = true)}>Delete…</button>
			{/if}
		{/if}
	</div>
</div>

<style>
	/*
	 * Each action is a small outlined control, drawn like the site's small
	 * buttons, so it reads as something to press and not only as a count.
	 */
	.actions {
		position: relative;
		display: flex;
		gap: 6px;
		align-items: center;
		margin: 0 0 2px;
	}

	.act {
		display: inline-flex;
		flex: none;
		gap: 6px;
		align-items: center;
		justify-content: center;
		min-width: 40px;
		height: 32px;
		padding: 0 10px;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft),
			transform var(--motion-press) var(--ease-soft);
	}

	.act svg {
		flex: none;
	}

	.act .mono {
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 600;
	}

	.act .mono:empty {
		display: none;
	}

	@media (hover: hover) {
		.act:hover:not(:disabled) {
			color: var(--text-primary);
			background: var(--bg-secondary);
			border-color: var(--border-strong);
		}
	}

	/* A touch has no hover, so a press shows itself as it lands. */
	.act:active:not(:disabled) {
		background: var(--bg-secondary);
		transform: translateY(1px);
	}

	.act:disabled {
		cursor: not-allowed;
		opacity: 0.45;
	}

	/* What someone has done is shown in the room's ink, on a wash of it. */
	.act[data-on] {
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) 9%, var(--bg-elevated));
		border-color: color-mix(in srgb, var(--room) 45%, var(--border-medium));
	}

	@media (hover: hover) {
		.act[data-on]:hover:not(:disabled) {
			color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
			background: color-mix(in srgb, var(--room) 15%, var(--bg-elevated));
			border-color: var(--room);
		}
	}

	.act[data-on] svg {
		color: var(--room);
	}

	.more {
		margin-left: auto;
		color: var(--text-tertiary);
		background: none;
		border-color: transparent;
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

	/*
	 * It unrolls downward from the button, as the site's other menus do, and
	 * rolls back up, quicker, when it is put away. What is cut away while it
	 * rolls is set out a little past its edges, so its shadow is not cut too.
	 */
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

	.menu a,
	.menu button {
		display: block;
		padding: 8px 10px;
		font: inherit;
		font-size: 0.92rem;
		color: var(--text-primary);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.menu a:hover,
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
		max-width: 240px;
		margin: 0;
		padding: 8px 10px 6px;
		font-size: 0.92rem;
	}

	/*
	 * On a phone a finger needs more to press than a pointer does, and the
	 * row has no room to spare: the four share it equally, whatever their
	 * counts, and the menu keeps a fixed corner.
	 */
	@media (max-width: 760px) {
		.actions {
			gap: 5px;
		}

		.act {
			flex: 1 1 0;
			gap: 5px;
			min-width: 0;
			height: 40px;
			padding: 0 4px;
		}

		.more {
			flex: 0 0 36px;
			margin-left: 0;
		}
	}
</style>
