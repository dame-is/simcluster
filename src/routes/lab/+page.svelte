<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import { hostOf, safeUrl } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { EASE, fold, fresh, moved, play, thumb, TRAVEL } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	const room = roomById('lab')!;

	let order = $state<'votes' | 'new'>('votes');
	const experiments = $derived(
		[...store.db.experiments].sort((a, b) =>
			order === 'votes' ? b.votes.length - a.votes.length || b.at - a.at : b.at - a.at
		)
	);

	let title = $state('');
	let url = $state('');
	let about = $state('');
	const linkOk = $derived(safeUrl(url) !== null);

	let compose = $state<ReturnType<typeof Compose>>();

	// The experiment that was added last, so the button can say whether it is still on its way.
	let sent = $state<string | null>(null);

	function add(event: SubmitEvent) {
		event.preventDefault();
		const id = store.addExperiment(title, about, url);
		if (!id) return;
		sent = id;
		title = url = about = '';
		compose?.close();
	}

	/** Give an upvote or take it back. Giving one makes its arrow hop; taking one back is quiet. */
	function vote(button: HTMLButtonElement, id: string, held: boolean) {
		store.toggleVote(id);
		if (held) return;
		play(
			button.querySelector('svg'),
			[{ translate: '0 0' }, { translate: '0 -5px' }, { translate: '0 0' }],
			{ duration: TRAVEL, easing: EASE.soft }
		);
	}
</script>

<RoomShell {room}>
	{#snippet bones()}
		<div class="lab">
			<div>
				<!-- On a phone the order is on the dock, which waits for the room. -->
				{#if !display.phone}
					<div class="sort">
						<i class="bone" data-shape="block" style:--bone-w="7.4em" style:--bone-h="32px"></i>
						<i class="bone" data-shape="block" style:--bone-w="4.8em" style:--bone-h="32px"></i>
					</div>
				{/if}
				<ul class="list">
					{#each [[44, 76], [61, 0], [36, 58], [52, 88]] as [name, about], i (i)}
						<li class="card">
							<i class="bone" data-shape="block" style:--bone-w="48px" style:--bone-h="56px"></i>
							<div class="what">
								<span class="t"><i class="bone" style:--bone-w="{name}%"></i></span>
								<i class="bone" style:--bone-w="8em"></i>
								{#if about}<i class="bone" style:--bone-w="{about}%"></i>{/if}
								<i class="bone" style:--bone-w="10em"></i>
							</div>
						</li>
					{/each}
				</ul>
			</div>
			{@render composeBones(3)}
		</div>
	{/snippet}

	<div class="lab">
		<section aria-label="Experiments">
			<!-- On a phone these go to the dock, with the button that adds one. -->
			<DockTools label="Lab tools">
				<div class="sort switch" role="group" aria-label="Order" {@attach thumb}>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={order === 'votes'}
						onclick={() => (order = 'votes')}
					>
						Most upvoted
					</button>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={order === 'new'}
						onclick={() => (order = 'new')}
					>
						Newest
					</button>
				</div>
				{#if display.phone}
					<button
						class="btn add"
						data-size="small"
						data-kind="primary"
						type="button"
						onclick={() => compose?.open()}
					>
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.8" />
						</svg>
						<span>Add <span class="more">yours</span></span>
					</button>
				{/if}
			</DockTools>

			<ul class="list">
				<!-- A change of order, or a vote that changes it, moves each card to its new place. -->
				{#each experiments as e, i (e.id)}
					{const mine = $derived(!!store.me && e.votes.includes(store.me.id))}
					<li class="card" animate:moved={{ i }} in:fresh={{ parted: true }}>
						<button
							class="vote"
							type="button"
							aria-pressed={mine}
							aria-label="{mine ? 'Take back your upvote for' : 'Upvote'} {e.title}. {e.votes
								.length} so far."
							disabled={!store.me}
							onclick={(event) => vote(event.currentTarget, e.id, mine)}
						>
							<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
								<path d="M8 3.5 13 10H3z" fill="currentColor" />
							</svg>
							<span class="mono"><Roll value={e.votes.length} /></span>
						</button>
						<div class="what">
							<a
								class="t"
								href={e.url}
								rel={e.url.startsWith('/') ? undefined : 'noopener noreferrer'}
							>
								{e.title}
							</a>
							<span class="host mono">{hostOf(e.url)}</span>
							{#if e.about}<p>{e.about}</p>{/if}
							<Byline by={e.by} at={e.at} />
						</div>
					</li>
				{/each}
			</ul>
		</section>

		<Compose
			bind:this={compose}
			title="Add yours"
			action="Add yours"
			button={false}
			note="A prototype, a half-finished idea, a strange little page. Anything you made. During a Crossings season, upvotes from members of other Map communities lay planks on their bridge."
		>
			{#if store.me}
				<form onsubmit={add}>
					<div>
						<label class="label" for="lab-title">Name</label>
						<input id="lab-title" class="field" maxlength="80" bind:value={title} required />
					</div>
					<div>
						<label class="label" for="lab-url">Link</label>
						<input
							id="lab-url"
							class="field"
							inputmode="url"
							placeholder="https://"
							aria-invalid={url.trim() !== '' && !linkOk}
							bind:value={url}
							required
						/>
						{#if url.trim() && !linkOk}
							<p class="small bad" in:fold out:fold>That does not look like a web link.</p>
						{/if}
					</div>
					<div>
						<label class="label" for="lab-about">What is it? (optional)</label>
						<textarea id="lab-about" class="field" rows="3" maxlength="400" bind:value={about}
						></textarea>
					</div>
					<BusyButton
						label="Add to the lab"
						doing="Adding"
						done="Added"
						busy={store.sending(sent)}
						ok={store.db.experiments.some((e) => e.id === sent)}
						data-kind="primary"
						type="submit"
						disabled={!title.trim() || !linkOk}
					/>
				</form>
			{/if}
		</Compose>
	</div>
</RoomShell>

<style>
	.lab {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.sort {
		display: flex;
		gap: 4px;
		height: var(--cell);
		align-items: start;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.list .card {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 16px;
		padding: 14px 18px 14px 14px;
	}

	.vote {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 2px;
		width: 48px;
		height: 56px;
		font-weight: 500;
		color: var(--text-secondary);
		background: var(--bg-secondary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		cursor: pointer;
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	.vote:hover:not(:disabled) {
		border-color: var(--room);
	}

	.vote:disabled {
		cursor: not-allowed;
		opacity: 0.7;
	}

	.vote[aria-pressed='true'] {
		color: var(--on-room);
		background: var(--room);
		border-color: var(--room);
	}

	.what {
		display: grid;
		gap: 4px;
		justify-items: start;
	}

	/* A name not yet read still takes the line a name does. */
	span.t {
		width: 100%;
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		color: var(--text-primary);
		overflow-wrap: anywhere;
	}

	.host {
		color: var(--text-tertiary);
	}

	.what p {
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	form > div {
		width: 100%;
	}

	.bad {
		margin-top: 4px;
		color: var(--danger);
	}

	@media (max-width: 760px) {
		.lab {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		/* On the dock: the order at one end, the button that adds one at the other. */
		.sort {
			height: auto;
		}

		.add {
			margin-left: auto;
		}

		.add span {
			white-space: nowrap;
		}

		.list .card {
			gap: 12px;
			padding: 12px 14px 12px 12px;
		}
	}

	/* The narrowest phones have room for the one word. */
	@media (max-width: 359px) {
		.more {
			display: none;
		}
	}
</style>
