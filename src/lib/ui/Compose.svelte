<script lang="ts" module>
	import { display } from './screen.svelte.ts';

	export { bones };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { CANNOT_WRITE, spaceless } from '#lib/atproto/spaceless.svelte.ts';

	/**
	 * Where a room takes something new: a thread, a poll. In a wide
	 * window it is a card that stays beside the list. On a phone the list has
	 * the screen, and this is a button over its corner, by the thumb, that
	 * opens the form as a sheet. The sheet hangs from the top of the screen,
	 * so the keyboard comes up under it and not over it. It drops into place
	 * as the veil comes up behind it (`dialog.drop` in src/motion.css).
	 *
	 * A room with other tools on the dock puts the button there with them
	 * (`button={false}`, and `open()` from its own).
	 *
	 * A room whose list has the sheet's whole width has no room beside it
	 * for the card (`aside={false}`, as the redth.at room's floor and ledger
	 * do). There the form is a box in a wide window too, under the site's
	 * tools, and the room opens it with `open()` from a button of its own.
	 *
	 * Every room that has one keeps what is written in one of the group's
	 * spaces. So for a member whose server keeps none it says that, in place
	 * of a form that couldn't be sent.
	 */
	let {
		title,
		action,
		note,
		button = true,
		aside = true,
		children
	}: {
		/** What the card is headed: "Start a thread". */
		title: string;
		/** What the phone's button says: "New thread". */
		action: string;
		/** A line under the heading. */
		note?: string;
		/** Whether a phone gets the button over the corner, or the room opens the sheet itself. */
		button?: boolean;
		/** Whether a wide window keeps the card beside the list, or the room opens it as a box there too. */
		aside?: boolean;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	let sheet = $state<HTMLDialogElement>();

	/** Bring the sheet up: on a phone, or wherever the card does not stand beside the list. */
	export function open() {
		sheet?.showModal();
	}

	/** Put the sheet away, once what it was for is done. */
	export function close() {
		sheet?.close();
	}
</script>

<!--
  What stands in for the card until the room is open: a heading, `fields`
  things to fill in, the last of them the tall one, and a button. A phone
  has only the button over the corner, which waits for the room.
-->
{#snippet bones(fields: number = 2)}
	{#if !display.phone}
		<div class="card body">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h2><i class="bone" style:--bone-w="8em"></i></h2>
			{#each { length: fields }, i (i)}
				<div>
					<span class="label"><i class="bone" style:--bone-w="{[3.2, 9, 6][i % 3]}em"></i></span>
					<i class="bone" data-shape="block" style:--bone-h={i === fields - 1 ? '96px' : '40px'}
					></i>
				</div>
			{/each}
			<i class="bone" data-shape="block" style:--bone-w="7.5em"></i>
		</div>
	{/if}
{/snippet}

{#snippet inside()}
	{#if spaceless.has(account.did)}
		<p class="small muted">{CANNOT_WRITE}</p>
	{:else}
		{#if note}<p class="small muted">{note}</p>{/if}
		{@render children()}
	{/if}
{/snippet}

{#if display.phone || !aside}
	{#if display.phone && button}
		<button class="btn fab" data-kind="primary" type="button" onclick={open}>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.8" />
			</svg>
			{action}
		</button>
	{/if}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<dialog
		class="sheet drop"
		data-wide={display.phone ? undefined : ''}
		aria-labelledby="{uid}-title"
		bind:this={sheet}
		onclick={(event) => {
			// A press on the veil round the sheet, not on the sheet.
			if (event.target === event.currentTarget) close();
		}}
	>
		<div class="body">
			<div class="head">
				<h2 id="{uid}-title">{title}</h2>
				<button class="btn x" data-kind="quiet" data-size="small" type="button" onclick={close}>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
					</svg>
					<span class="sr-only">Close</span>
				</button>
			</div>
			{@render inside()}
		</div>
	</dialog>
{:else}
	<aside class="card body">
		<h2>{title}</h2>
		{@render inside()}
	</aside>
{/if}

<style>
	.body {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	h2 {
		font-size: 1.14rem;
	}

	/* With the dock folded into the mark, it comes down beside the mark, centred on its row (src/app.css, --dock-drop). */
	.fab {
		position: fixed;
		right: calc(var(--page-edge) + var(--dock-aside-right));
		bottom: calc(var(--dock-space) + 8px);
		z-index: 25;
		min-height: 48px;
		padding: 0 18px 0 14px;
		box-shadow: var(--shadow-pop);
		translate: 0 calc(var(--dock-drop) + 4px * var(--dock-folded));
		/* A button's own, and how it moves with the dock. */
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft),
			opacity var(--motion-quick) var(--ease-soft),
			transform var(--motion-press) var(--ease-soft),
			translate var(--dock-move),
			right var(--dock-step);
	}

	.sheet {
		position: fixed;
		inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
		width: auto;
		max-width: none;
		max-height: calc(100dvh - var(--inset-top) - 2 * var(--dock-gap));
		margin: 0;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
	}

	.sheet::backdrop {
		background: var(--veil);
	}

	/* In a wide window: a box under the site's tools, as wide as the card beside a list would be and a little more. */
	.sheet[data-wide] {
		inset: calc(var(--bar-h) + 24px) 0 auto;
		width: min(calc(var(--cell) * 12), calc(100vw - 2 * var(--page-edge)));
		max-height: calc(100dvh - var(--bar-h) - 48px);
		margin-inline: auto;
		border-radius: var(--radius-card);
	}

	.sheet[data-wide] .body {
		padding: 18px;
	}

	.sheet .body {
		padding: 14px 16px 16px;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.x {
		width: 40px;
		margin: -6px -8px -6px 0;
		padding: 0;
		color: var(--text-secondary);
	}
</style>
