<script lang="ts">
	import { untrack } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import { longDate } from '#lib/directory/load.ts';
	import { INVITED_TIERS } from '#lib/site.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { lateLine, standingLine } from './closeness.ts';
	import { scores } from './closeness.svelte.ts';
	import { pictureFor } from './picture.svelte.ts';
	import { distanceOf } from './rings.ts';
	import Rings from './Rings.svelte';

	/**
	 * What someone with neither label is told as they come back from signing
	 * in (src/lib/ui/Arrival.svelte): how close they are, as a picture, and
	 * what the labels come from. Whether they are asked about was up to them,
	 * a box as they signed in (src/lib/ui/SignIn.svelte). Without it, or with
	 * no score to draw, it is the words alone. The Group page has the scores
	 * themselves (./Closeness.svelte).
	 */

	$effect(() => {
		const session = account.session;
		const allowed = account.readingScores !== 'no';
		untrack(() => scores.keep(session, allowed));
	});

	const closeness = $derived(scores.closeness);
	const distance = $derived(closeness ? distanceOf(closeness) : null);
	const picture = pictureFor(() => distance);
	const late = $derived(
		closeness && picture.saved && !picture.listed ? lateLine(closeness, picture.saved.on) : null
	);
	const tiers = INVITED_TIERS.join(' or ');
</script>

{#if scores.placing}
	<Skeleton ready={!!closeness} label="Asking the labeler how close you are…">
		{#snippet bones()}
			<div class="where">
				<i class="bone round" data-shape="disc"></i>
				<p><i class="bone" style:--bone-w="82%"></i></p>
			</div>
		{/snippet}
		{#if closeness && distance !== null}
			<div class="where">
				<div class="picture"><Rings {distance} {picture} /></div>
				<p class="says">{standingLine(closeness)}</p>
			</div>
		{/if}
	</Skeleton>
{/if}

{#if late}
	<p>{late}</p>
{:else}
	<p>
		Invites go to accounts labelled {tiers}. The labels come from how deep an account sits in the
		web of mutual follows, so there’s no number of followers to reach. Follow people, chat with
		them, and you might pick one up along the way.
	</p>
{/if}

{#if scores.placing}
	<p class="small muted">
		<!-- Not a link: it would take the focus from the first button as the screen opens. -->
		From @{LABELER.handle}, which gives out the labels{closeness
			? `, as of ${longDate(closeness.snapshot)}`
			: ''}. Only you see it, and you can find it again on the Group page. The rest of the site is
		open to everyone.
	</p>
{:else}
	{#if closeness}
		<p class="small muted">
			The labeler has no score for you yet, so there’s no saying how close you are. You may be
			outside the part of the network it looks at.
		</p>
	{/if}
	<p class="small muted">Meanwhile, the rest of the site is open to everyone.</p>
{/if}

<style>
	.where {
		display: grid;
		gap: 10px;
	}

	.picture {
		width: min(100%, 290px);
		/* There is room over the picture for someone right at the top of it, and the gap above will do for the rest. */
		margin: -14px auto 0;
	}

	.says {
		font-size: 1.1rem;
		font-weight: 600;
		color: var(--text-primary);
		text-align: center;
		text-wrap: balance;
	}

	/* The outer line's circle, while the answer is on its way: as big as it will be, in the picture's room. */
	.round {
		width: min(63%, 184px);
		height: auto;
		margin: 39px auto 53px;
		aspect-ratio: 1;
	}

	.where > p > .bone {
		margin: 0 auto;
	}

	p {
		color: var(--text-secondary);
	}

	.muted {
		color: var(--text-tertiary);
	}
</style>
