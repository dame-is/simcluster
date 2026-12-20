<script lang="ts" module>
	import Ledger, { bones as ledgerBones } from './Ledger.svelte';
	import ListCard, { bones as listBones } from './ListCard.svelte';
	import MemberCard, { bones as cardBones } from './MemberCard.svelte';
	import type { View } from './view.svelte.ts';

	export { bones };
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { Directory, Member, Order } from './members.ts';

	/**
	 * The accounts given, in the order given, laid out as `view` says: small
	 * cards in a grid (the usual way, and the only one an account's page
	 * uses for its mutuals), fuller cards one to a row, or a ledger. Given
	 * `onorder`, the ledger's headings can reorder the list.
	 *
	 * A card is a few dozen elements, and the directory has several hundred
	 * of them, so they are not all made at once. The first screenful is, and
	 * the rest follow a batch to a frame. Until its card is made an account
	 * holds its place with an empty cell of the card's height, so the page is
	 * its full length from the start and nothing moves as the cards arrive.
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

	/** How many cards are made straight away, and how many more with each frame after. */
	const FIRST = 40;
	const BATCH = 48;

	// Whose cards have been made. Once made a card stays, for as long as its account is listed.
	const made = new SvelteSet<string>();

	$effect(() => {
		const dids = members.map((member) => member.did);
		let at = 0;
		let frame = 0;
		const more = (n: number) => {
			for (let added = 0; at < dids.length && added < n; at++) {
				if (made.has(dids[at])) continue;
				made.add(dids[at]);
				added++;
			}
			if (at < dids.length) frame = requestAnimationFrame(() => more(BATCH));
		};
		untrack(() => {
			// An account that has left the list starts over if it comes back.
			const listed = new Set(dids);
			for (const did of made) if (!listed.has(did)) made.delete(did);
			more(FIRST);
		});
		return () => cancelAnimationFrame(frame);
	});

	const ready = (at: number, did: string) => at < FIRST || made.has(did);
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
	<ul class="people" data-view={view}>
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
