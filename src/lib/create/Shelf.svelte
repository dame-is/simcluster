<!--
  A member's own tapes on the music board in the Create room: the ones this
  browser has kept, the one changed last first. From here a tape is opened,
  copied to change without changing the one it came from, or removed, and a
  new one is started.

  This is also where a tape goes on the group's shelf (./GroupShelf.svelte
  shows it, under the board). Each tape says where it stands with the shelf
  (./group.ts) and has what can be done about it: put it up, which is asked
  about once, since it puts the tape in front of the whole group under the
  member's name; change the one it was put up as; or take it down.

  A sign-in from before the site kept tapes does not allow one to be
  written. The sheet says so at its head, with the button that signs in
  again, and offers nothing that would be refused (./group.svelte.ts).

  The tapes are kept in this browser and nowhere else (./shelf.ts), so the
  sheet says so: clearing the browser's data, or opening the site in another
  browser, shows none.
-->
<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { standingSaid } from './group.ts';
	import { MOST_TAPES } from './shelf.ts';
	import { studio } from './studio.svelte.ts';
	import { summary, type Tape } from './tape.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const titleId = $props.id();
	const drawn = kept(() => open || null);
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	/** The time the sheet was opened, which "3 h ago" is counted from. */
	let now = $state(0);
	$effect(() => {
		if (open) now = Date.now();
	});

	/**
	 * What is being asked about, once, before it is done: removing a tape from
	 * this browser, putting one on the group's shelf, or taking one down.
	 */
	let asking = $state<{ tape: string; what: 'remove' | 'put' | 'down' } | null>(null);
	/** What came of the last thing asked of the group's shelf. */
	let told = $state('');
	$effect(() => {
		if (open) return;
		asking = null;
		told = '';
		groupShelf.heard();
	});

	function show(id: string) {
		studio.openTape(id);
		open = false;
	}

	function start() {
		studio.fresh();
		open = false;
	}

	function copy() {
		studio.copy();
		open = false;
	}

	function remove(id: string) {
		asking = null;
		studio.removeTape(id);
	}

	function put(tape: Tape) {
		asking = null;
		told = groupShelf.put(tape).words;
	}

	function takeDown(id: string) {
		asking = null;
		groupShelf.takeDown(id);
		told = 'It is off the group’s shelf, and still with your tapes here.';
	}
</script>

<!-- A click on the backdrop closes it; Escape does the same for a keyboard. -->
<dialog
	{@attach modal}
	class="card cr-dialog drop"
	aria-labelledby={titleId}
	onclose={() => (open = false)}
	onclick={(event) => {
		if (event.target === event.currentTarget) open = false;
	}}
>
	{#if drawn.current}
		<header class="cr-dialog-head">
			<h2 id={titleId}>Your tapes</h2>
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				aria-label="Close"
				onclick={() => (open = false)}
			>
				<Glyph name="x" />
			</button>
		</header>
		<div class="cr-dialog-body" {@attach fades}>
			<div class="cr-row">
				<button class="btn" data-kind="primary" type="button" onclick={start}>
					<Glyph name="plus" /> New tape
				</button>
				<button class="btn" type="button" onclick={copy}>
					<Glyph name="copy" /> Copy the open one
				</button>
			</div>
			{#if groupShelf.short}
				<aside class="again card">
					<p>
						<strong>
							Putting a tape on the group’s shelf needs a permission your sign-in doesn’t have yet.
						</strong>
						Sign in again to grant it. You come back to this page, and your tapes are still here.
					</p>
					<div class="cr-row">
						<button
							class="btn"
							data-kind="primary"
							type="button"
							disabled={account.busy}
							onclick={() => account.signInAgain()}
						>
							Sign in again
						</button>
					</div>
				</aside>
			{/if}
			<p class="small told" role="status">{groupShelf.refusal || told}</p>
			<ul>
				{#each studio.shelf.tapes as row (row.id)}
					{const here = $derived(row.id === studio.tape.id && !studio.visiting)}
					<!-- The open tape is read from the board, which is a moment ahead of what the browser has kept. -->
					{const tape = $derived(here ? studio.tape : row)}
					{const stand = $derived(groupShelf.standing(tape))}
					{const said = $derived(stand ? standingSaid(stand) : '')}
					<li class="card" data-here={here || undefined}>
						<div class="top">
							<div class="words">
								<strong>{tape.name}</strong>
								<span class="small muted">{summary(tape)}</span>
								<span class="mono when">
									{here ? 'On the board' : `Changed ${timeAgo(tape.changed, now)}`}
								</span>
							</div>
							<div class="ways">
								{#if !here}
									<button class="btn" data-size="small" type="button" onclick={() => show(tape.id)}>
										Open
									</button>
								{/if}
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									aria-label="Remove {tape.name} from your tapes"
									onclick={() => (asking = { tape: tape.id, what: 'remove' })}
								>
									Remove
								</button>
							</div>
						</div>
						<!-- Taking down is only asked about while the tape is still up: if it has gone meanwhile, the row says where it stands. -->
						{#if asking?.tape === tape.id && (asking.what !== 'down' || stand?.is === 'up')}
							<div class="ask">
								{#if asking.what === 'remove'}
									<p class="small">
										<strong>Remove “{tape.name}” from your tapes?</strong>
										This browser is the only place it is kept.
										{#if stand?.is === 'up'}The one on the group’s shelf stays there.{/if}
									</p>
									<div class="cr-row">
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => remove(tape.id)}
										>
											Yes, remove it
										</button>
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => (asking = null)}
										>
											Keep it
										</button>
									</div>
								{:else if asking.what === 'put'}
									<p class="small">
										<strong>Put “{tape.name}” on the group’s shelf?</strong>
										Everyone in the group will be able to play it, keep a copy of it and make something
										from it, and it will say it is by you.
										{#if stand?.is === 'off' && stand.from}
											It will say it was made from “{stand.from.tape.name}” by
											{stand.from.by.name}.
										{/if}
										{#if tape.tracks.some((track) => track.kind === 'voice')}
											A voice’s take stays in this browser: the tape goes up without it.
										{/if}
										You can change it or take it down afterwards.
									</p>
									<div class="cr-row">
										<button
											class="btn"
											data-kind="primary"
											data-size="small"
											type="button"
											onclick={() => put(tape)}
										>
											Put it up
										</button>
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => (asking = null)}
										>
											Not now
										</button>
									</div>
								{:else if stand?.is === 'up'}
									{const id = $derived(stand.id)}
									<p class="small">
										<strong>Take “{tape.name}” down from the group’s shelf?</strong>
										It stays with your tapes here. A tape someone made from it will say the one it was
										made from is not on the shelf now.
									</p>
									<div class="cr-row">
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => takeDown(id)}
										>
											Yes, take it down
										</button>
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => (asking = null)}
										>
											Leave it up
										</button>
									</div>
								{/if}
							</div>
						{:else if stand && (said || (stand.is === 'off' && !groupShelf.short))}
							<div class="shelf">
								{#if said}<span class="small muted">{said}.</span>{/if}
								{#if !groupShelf.short}
									{#if stand.is === 'off'}
										<button
											class="btn"
											data-size="small"
											type="button"
											onclick={() => (asking = { tape: tape.id, what: 'put' })}
										>
											<Glyph name="shelf" /> Put on the group’s shelf
										</button>
									{:else if stand.is === 'up'}
										{#if !stand.same}
											<button class="btn" data-size="small" type="button" onclick={() => put(tape)}>
												Change the one on the shelf
											</button>
										{/if}
										<button
											class="btn"
											data-kind="quiet"
											data-size="small"
											type="button"
											aria-label="Take {tape.name} down from the group’s shelf"
											onclick={() => (asking = { tape: tape.id, what: 'down' })}
										>
											Take down
										</button>
									{/if}
								{/if}
							</div>
						{/if}
					</li>
				{:else}
					<li class="none small muted">No tapes yet. Save the one on the board, and it is here.</li>
				{/each}
			</ul>
			<p class="small muted">
				These are kept in this browser, up to {MOST_TAPES} of them, and nowhere else. The board keeps
				the open one as you go, and Save keeps it at once. Another browser or a cleared one starts with
				none. A tape on the group’s shelf is kept with the group’s rooms as well, so you can open it from
				the shelf wherever you sign in, and a link, under Send, hands one to anyone.
			</p>
		</div>
	{/if}
</dialog>

<style>
	ul {
		display: grid;
		gap: 8px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	li.card {
		display: grid;
		gap: 8px;
		padding: 10px 12px;
	}

	li[data-here] {
		border-color: var(--data-2);
		border-left-width: 5px;
	}

	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		justify-content: space-between;
	}

	.words {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.words strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.when {
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.ways {
		display: flex;
		gap: 6px;
	}

	/* Where the tape stands with the group's shelf, and what can be done about it. */
	.shelf {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: center;
		padding-top: 8px;
		border-top: var(--edge) dashed var(--border-medium);
	}

	.shelf span {
		flex: 1 1 18ch;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.ask {
		display: grid;
		gap: 8px;
		padding-top: 8px;
		border-top: var(--edge) dashed var(--border-medium);
	}

	.again {
		display: grid;
		gap: 10px;
		padding: 12px 14px;
		border-color: var(--danger-border);
		border-left-width: 6px;
	}

	/* No least height of its own: in a sheet too short for its rows, that would be all the room two lines got. */
	.told:empty {
		display: none;
	}

	p {
		max-width: 62ch;
		margin: 0;
	}
</style>
