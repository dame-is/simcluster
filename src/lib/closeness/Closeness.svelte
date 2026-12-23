<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import { longDate } from '#lib/directory/load.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { rowsOf, standingLine, written } from './closeness.ts';
	import { scores } from './closeness.svelte.ts';
	import { pictureFor } from './picture.svelte.ts';
	import { distanceOf } from './rings.ts';
	import Rings from './Rings.svelte';

	/**
	 * How close the signed-in person is to the simcluster, by the labeler's
	 * own scores: a card on the Group page (src/routes/group), which is where
	 * someone outside is told that the private rooms are for people inside.
	 * Someone without a label has the picture right after signing in too
	 * (./Newcomer.svelte), and this is where it is to be found again.
	 *
	 * Nobody is shown a score they didn't ask for. Until they allow it, the
	 * card says what it would show and has a button that asks at their server.
	 * Then it is one picture, of how far in they are (./Rings.svelte), with
	 * the same said beside it in words, and the scores themselves under that.
	 */

	$effect(() => {
		const session = account.session;
		const allowed = account.readingScores !== 'no';
		untrack(() => scores.keep(session, allowed));
	});

	const closeness = $derived(scores.closeness);
	const rows = $derived(closeness ? rowsOf(closeness) : []);
	const distance = $derived(closeness ? distanceOf(closeness) : null);

	const picture = pictureFor(() => distance);
</script>

{#snippet labeler()}
	<ClientLink href="https://bsky.app/profile/{LABELER.handle}">@{LABELER.handle}</ClientLink>
{/snippet}

{#if account.status === 'in'}
	<section class="card" aria-labelledby="closeness-title">
		<h2 id="closeness-title">How close you are to the simcluster</h2>

		{#if account.readingScores === 'no'}
			<p>
				{@render labeler()} gives out the simcluster and simfriends labels, and can tell you how far you
				are from one. Only you see it.
			</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={account.busy}
					onclick={() => account.allowReadingScores()}
				>
					Allow at {account.server ?? 'your server'}
				</button>
			</div>
		{:else if scores.status === 'error'}
			<p role="alert">Your scores couldn’t be read just now.</p>
			<div class="row">
				<button class="btn" data-size="small" type="button" onclick={() => scores.again()}>
					Try again
				</button>
			</div>
		{:else}
			<Skeleton ready={!!closeness} label="Asking the labeler for your scores…">
				{#snippet bones()}
					<div class="where">
						<i class="bone round" data-shape="disc"></i>
						<div class="stack">
							<p><i class="bone"></i><i class="bone" style:--bone-w="62%"></i></p>
							<p class="small">
								<i class="bone"></i><i class="bone"></i><i class="bone" style:--bone-w="40%"></i>
							</p>
						</div>
					</div>
				{/snippet}

				{#if closeness}
					<div class="where" data-alone={distance === null || undefined}>
						{#if distance !== null}<Rings {distance} {picture} />{/if}
						<div class="stack">
							{#if rows.length}
								<p class="says">{standingLine(closeness)}</p>
								<dl class="small">
									{#each rows as { tier, score } (tier)}
										<div>
											<dt>Your {tier} score</dt>
											<dd class="mono">{written(score)}</dd>
										</div>
									{/each}
								</dl>
								<p class="small muted">
									Each dot is an account on the <a href={resolve('/map')}>Map</a>. Scores run from
									−1 to 1, and 0 gets you in. From {@render labeler()}, {longDate(
										closeness.snapshot
									)}. Only you see yours.
								</p>
							{:else}
								<p>
									{@render labeler()} has no score for you yet. You may be outside the part of the network
									it looks at.
								</p>
							{/if}
						</div>
					</div>
				{/if}
			</Skeleton>
		{/if}
	</section>
{/if}

<style>
	.card,
	.stack {
		display: grid;
		gap: 12px;
	}

	.card {
		padding: 20px;
	}

	h2 {
		font-size: 1.15rem;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	/* The picture, and what it says beside it. On a phone the words go under it. */
	.where {
		display: grid;
		grid-template-columns: minmax(0, 11fr) minmax(0, 10fr);
		gap: 12px 24px;
		align-items: center;
	}

	.where[data-alone] {
		grid-template-columns: minmax(0, 1fr);
	}

	@media (max-width: 760px) {
		.where {
			grid-template-columns: minmax(0, 1fr);
		}

		/* The picture has room of its own over it, for someone right at the top. */
		.where:not([data-alone]) {
			margin-top: -16px;
		}
	}

	.says {
		font-size: 1.1rem;
		font-weight: 600;
		text-wrap: balance;
	}

	/* The outer line's circle, while the scores are on their way. */
	.round {
		width: 66%;
		height: auto;
		margin: 17%;
		aspect-ratio: 1;
	}

	dl {
		display: grid;
		margin: 0;
	}

	dl > div {
		display: flex;
		gap: 16px;
		align-items: baseline;
		justify-content: space-between;
		padding: 5px 0;
		border-top: 1px solid var(--border-subtle);
	}

	dl > div:last-child {
		border-bottom: 1px solid var(--border-subtle);
	}

	dd {
		margin: 0;
		font-weight: 600;
	}
</style>
