<script lang="ts">
	import { untrack } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { scores } from './closeness.svelte.ts';
	import { rowsOf } from './closeness.ts';
	import { pictureFor } from './picture.svelte.ts';
	import { distanceOf, EDGE } from './rings.ts';
	import Rings from './Rings.svelte';

	/**
	 * What someone with neither label is told as they come back from signing
	 * in (src/lib/ui/Arrival.svelte): where the private rooms are, how far from
	 * them they are, as a picture, and how people get closer. Someone whose
	 * scores give them a label is told about their invitation there instead.
	 *
	 * The labeler may have no score for someone far outside. They are at the
	 * edge of the picture, and it says so. If the labeler couldn't be asked, the
	 * rings are there without them. The Group page has the scores themselves
	 * (./Closeness.svelte).
	 */

	$effect(() => {
		const session = account.session;
		const allowed = account.readingScores !== 'no';
		untrack(() => scores.keep(session, allowed));
	});

	const closeness = $derived(scores.closeness);
	/** Whether there will be no answer: their server didn't allow it, or it didn't come. */
	const without = $derived(account.readingScores === 'no' || scores.status === 'error');
	const distance = $derived(
		closeness ? (distanceOf(closeness) ?? EDGE) : without ? null : undefined
	);
	const picture = pictureFor(() => distance);
</script>

<Skeleton ready={distance !== undefined} label="Asking the labeler how close you are…">
	{#snippet bones()}
		<div class="stack">
			<i class="bone round" data-shape="disc"></i>
			<p>
				<i class="bone"></i><i class="bone"></i><i class="bone" style:--bone-w="46%"></i>
			</p>
			<p class="small"><i class="bone" style:--bone-w="58%"></i></p>
		</div>
	{/snippet}
	{#if distance !== undefined}
		<div class="stack">
			<div class="picture"><Rings {distance} {picture} /></div>
			<p>
				The private rooms are inside the rings{distance === null
					? ''
					: ', and you’re outside them for now'}. Follow people in there, get to know them, and you
				may move closer.
			</p>
			<!-- Not a link: it would take the focus from the first button as the screen opens. -->
			<p class="small muted">
				{#if closeness && rowsOf(closeness).length}
					From @{LABELER.handle}. Only you see this.
				{:else if closeness}
					@{LABELER.handle} has no score for you yet, so you’re shown at the edge. Only you see this.
				{:else if scores.status === 'error'}
					We couldn’t ask @{LABELER.handle} how close you are just now.
				{:else}
					The rest of the site is open to everyone.
				{/if}
			</p>
		</div>
	{/if}
</Skeleton>

<style>
	.stack {
		display: grid;
		gap: 12px;
	}

	.picture {
		width: min(100%, 290px);
		/* There is room over the picture for someone right at the top of it, and the gap above will do for the rest. */
		margin: -14px auto 0;
	}

	/* The outer line's circle, while the answer is on its way: as big as it will be, in the picture's room. */
	.round {
		width: min(63%, 184px);
		height: auto;
		margin: 39px auto 53px;
		aspect-ratio: 1;
	}

	p {
		color: var(--text-secondary);
	}

	.muted {
		color: var(--text-tertiary);
	}
</style>
