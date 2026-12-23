<script lang="ts">
	import { untrack } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import { INVITED_TIERS } from '#lib/site.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { scores } from './closeness.svelte.ts';
	import { pictureFor } from './picture.svelte.ts';
	import { distanceOf } from './rings.ts';
	import Rings from './Rings.svelte';

	/**
	 * What someone with neither label is told as they come back from signing
	 * in (src/lib/ui/Arrival.svelte): how close they are, as a picture, and
	 * how people get closer. Someone whose scores give them a label is told
	 * about their invitation there instead. Whether the labeler is asked was
	 * up to them, a box as they signed in (src/lib/ui/SignIn.svelte). Without
	 * it, or with no score to draw, it is the words alone. The Group page has
	 * the scores themselves (./Closeness.svelte).
	 */

	$effect(() => {
		const session = account.session;
		const allowed = account.readingScores !== 'no';
		untrack(() => scores.keep(session, allowed));
	});

	const closeness = $derived(scores.closeness);
	const distance = $derived(closeness ? distanceOf(closeness) : null);
	const picture = pictureFor(() => distance);
	const tiers = INVITED_TIERS.join(' or ');
</script>

{#if scores.placing}
	<Skeleton ready={!!closeness} label="Asking the labeler how close you are…">
		{#snippet bones()}
			<div class="stack">
				<i class="bone round" data-shape="disc"></i>
				<p>
					<i class="bone"></i><i class="bone"></i><i class="bone" style:--bone-w="46%"></i>
				</p>
				<p class="small"><i class="bone" style:--bone-w="58%"></i></p>
			</div>
		{/snippet}
		{#if distance !== null}
			<div class="stack">
				<div class="picture"><Rings {distance} {picture} /></div>
				<p>
					The private rooms are inside the rings, and you’re outside them for now. Follow people in
					there, get to know them, and you may move closer.
				</p>
				<!-- Not a link: it would take the focus from the first button as the screen opens. -->
				<p class="small muted">From @{LABELER.handle}. Only you see this.</p>
			</div>
		{/if}
	</Skeleton>
{:else}
	<p>
		The private rooms are for people in the {tiers}. That comes from how deep an account sits in the
		web of mutual follows, so there’s no number of followers to reach. Follow people, chat with
		them, and you might find yourself in one along the way.
	</p>
	<p class="small muted">
		{closeness
			? 'There’s no score for you yet, so we can’t show how close you are.'
			: 'Meanwhile, the rest of the site is open to everyone.'}
	</p>
{/if}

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
