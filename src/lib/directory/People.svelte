<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { cardLook } from './look.svelte.ts';
	import MemberCard from './MemberCard.svelte';
	import type { Directory, Member } from './members.ts';

	/**
	 * A grid of small cards, one for each account given, in the order given.
	 *
	 * A card is a few dozen elements, and the directory has several hundred
	 * of them, so they are not all made at once. The first screenful is, and
	 * the rest follow a batch to a frame. Until its card is made an account
	 * holds its place with an empty cell of the card's height, so the page is
	 * its full length from the start and nothing moves as the cards arrive.
	 */
	let { directory, members }: { directory: Directory; members: Member[] } = $props();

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
</script>

<ul class="people" data-look={cardLook.current}>
	{#each members as member, at (member.did)}
		<li>
			{#if at < FIRST || made.has(member.did)}<MemberCard {directory} {member} />{/if}
		</li>
	{/each}
</ul>

<style>
	/* How narrow a card may get and how tall it is, which depend on the drawing. */
	.people {
		--col: calc(var(--cell) * 6);
		--row: calc(var(--cell) * 3 - var(--u));

		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(var(--col), 100%), 1fr));
		gap: var(--u);
		width: 100%;
	}

	.people[data-look='stub'],
	.people[data-look='seal'] {
		--col: calc(var(--cell) * 7);
		--row: calc(var(--cell) * 2 - var(--u));
	}

	.people[data-look='badge'] {
		--col: calc(var(--cell) * 4.25);
		--row: calc(var(--cell) * 6 - var(--u));
	}

	/* Cards far down the list are not laid out until they are near the window. */
	li {
		height: var(--row);
		content-visibility: auto;
		contain-intrinsic-size: auto var(--row);
	}
</style>
