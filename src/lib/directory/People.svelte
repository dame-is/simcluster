<script lang="ts" module>
	import Ledger, { bones as ledgerBones } from './Ledger.svelte';
	import ListCard, { bones as listBones } from './ListCard.svelte';
	import MemberCard, { bones as cardBones } from './MemberCard.svelte';
	import type { View } from './view.svelte.ts';

	export { bones };
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { batch, below, lately, NEVER, timed, types } from './batches.ts';
	import type { Directory, Member, Order } from './members.ts';

	/**
	 * The accounts given, in the order given, laid out as `view` says: small
	 * cards in a grid (the usual way, and the only one an account's page
	 * uses for its mutuals), fuller cards one to a row, or a ledger. Given
	 * `onorder`, the ledger's headings can reorder the list.
	 *
	 * A card is a few dozen elements, and the directory has several hundred
	 * of them, so they are not all made at once. The first screenful is, and
	 * the rest follow a batch to a frame, and a smaller batch while somebody
	 * is typing and the cards still to make are below the window
	 * (batches.ts), so the filter's next letter is not kept waiting by the
	 * cards the last one brought back. Until its card is made an account
	 * holds its place with an empty cell of the card's height, so the page
	 * is its full length from the start and nothing moves as the cards
	 * arrive.
	 */
	let {
		directory,
		members,
		view = 'cards',
		order,
		onorder
	}: {
		directory: Directory;
		members: Member[];
		view?: View;
		order?: Order;
		onorder?: (order: Order) => void;
	} = $props();

	/** How many cards are made straight away. The rest follow a batch to a frame (batches.ts). */
	const FIRST = 40;

	/*
	 * Whose cards have been made, by identifier. Once made a card stays, for as
	 * long as its account is listed. A record and not a set: each cell then
	 * waits on its own account alone, where a set had every empty cell ask
	 * again each time any card was made.
	 */
	const made = $state<Record<string, true>>({});

	/*
	 * When somebody last typed into a field, such as the filter over the list.
	 * Heard on the window for as long as the list is on the page, so the key
	 * that brings accounts back is known by the time their cards are made.
	 */
	let key = NEVER;

	/** The list, where it is one: the ledger keeps its own rows, and its batches are always the usual. */
	let list = $state<HTMLUListElement>();

	$effect(() => {
		const keyed = (event: KeyboardEvent) => {
			if (types(event.target as Element | null)) key = performance.now();
		};
		const heard = { capture: true, passive: true };
		window.addEventListener('keydown', keyed, heard);
		return () => window.removeEventListener('keydown', keyed, heard);
	});

	$effect(() => {
		const dids = members.map((member) => member.did);
		let at = 0;
		let frame = 0;
		// How long a card has been taking to make.
		let each = 0;
		let over = false;
		const stop = () => {
			over = true;
			cancelAnimationFrame(frame);
		};
		const more = (n: number, time: boolean) => {
			const began = performance.now();
			let added = 0;
			for (; at < dids.length && added < n; at++) {
				if (made[dids[at]]) continue;
				made[dids[at]] = true;
				added++;
			}
			if (at >= dids.length) return stop();
			// The cards are made once this has returned. How long that took says how
			// many a small batch can hold (batches.ts).
			void tick().then(() => {
				if (over) return;
				if (time) each = timed(each, performance.now() - began, added);
				frame = requestAnimationFrame(() => {
					// A small batch only while somebody is typing, and only once the cards
					// still to make are below the window, where nobody sees them missing.
					const small =
						lately(key, performance.now()) &&
						below(list?.children[at]?.getBoundingClientRect().top, window.innerHeight);
					more(batch(each, small), true);
				});
			});
		};
		untrack(() => {
			// An account that has left the list starts over if it comes back.
			const listed = new Set(dids);
			for (const did of Object.keys(made)) if (!listed.has(did)) delete made[did];
			// The first screenful is made with the list itself, so it says nothing of the pace.
			more(FIRST, false);
		});
		return stop;
	});

	const ready = (at: number, did: string) => at < FIRST || made[did] === true;
</script>

<!-- What stands in for the list before there is one to fill it: so many cards, or lines, with nothing on them. -->
{#snippet bones(cards: number, view: View = 'cards')}
	{#if view === 'ledger'}
		{@render ledgerBones(cards * 2)}
	{:else}
		<ul class="people" data-view={view}>
			{#each { length: cards }, i (i)}
				<li>
					{#if view === 'list'}{@render listBones()}{:else}{@render cardBones()}{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#if view === 'ledger'}
	<Ledger {directory} {members} {ready} {order} {onorder} />
{:else}
	<ul class="people" data-view={view} bind:this={list}>
		{#each members as member, at (member.did)}
			<li>
				{#if ready(at, member.did)}
					{#if view === 'list'}
						<ListCard {directory} {member} />
					{:else}
						<MemberCard {directory} {member} />
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	/*
	 * The list is a container named `people`: a fuller card lays itself out
	 * by its width, and so is each row's height here, so the two agree.
	 */
	.people {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(calc(var(--cell) * 6), 100%), 1fr));
		gap: var(--u);
		width: 100%;
		container: people / inline-size;
	}

	.people[data-view='list'] {
		grid-template-columns: minmax(0, 1fr);
	}

	/* Every cell is a card's height, and cards far down the list are not laid out until they are near the window. */
	li {
		--row: calc(var(--cell) * 3 - var(--u));

		height: var(--row);
		content-visibility: auto;
		contain-intrinsic-size: auto var(--row);
	}

	/* A fuller card is four cells high, and five where the list is narrow and its bio has a row of its own. */
	.people[data-view='list'] li {
		--row: calc(var(--cell) * 4 - var(--u));
	}

	@container people (max-width: 640px) {
		.people[data-view='list'] li {
			--row: calc(var(--cell) * 5 - var(--u));
		}
	}
</style>
