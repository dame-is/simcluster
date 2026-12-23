<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import { longDate } from '#lib/directory/load.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { isOver, placeOf, rowsOf, standingLine, written } from './closeness.ts';
	import { scores } from './closeness.svelte.ts';

	/**
	 * How close the signed-in person is to the simcluster and simfriends
	 * labels, in the labeler's own numbers: a card on the Group page
	 * (src/routes/group), which is where someone who isn't invited is told
	 * that invitations follow the labels.
	 *
	 * Nobody is shown a score they didn't ask for. Until they allow it, the
	 * card says what it would show and has a button that asks at their server.
	 * Each score is a mark on a line from -1 to 1 with the label's own line in
	 * the middle, and the number is written out beside its name, so the
	 * drawing is for the eye only.
	 */

	$effect(() => {
		const session = account.session;
		const allowed = account.readingScores !== 'no';
		untrack(() => scores.keep(session, allowed));
	});

	const closeness = $derived(scores.closeness);
	const rows = $derived(closeness ? rowsOf(closeness) : []);
</script>

{#snippet labeler()}
	<ClientLink href="https://bsky.app/profile/{LABELER.handle}">@{LABELER.handle}</ClientLink>
{/snippet}

{#if account.status === 'in'}
	<section class="card" aria-labelledby="closeness-title">
		<h2 id="closeness-title">How close you are to the labels</h2>

		{#if account.readingScores === 'no'}
			<p>
				{@render labeler()}, which gives out the simcluster and simfriends labels, scores how far an
				account is from having one. It tells people only their own, so your server has to ask for
				you.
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
			<p class="small muted">
				This asks for one more permission, to read your scores. Only you see them here, and the site
				keeps no copy.
			</p>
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
					<div class="stack">
						<p><i class="bone" style:--bone-w="62%"></i></p>
						<i class="bone" data-shape="block" style:--bone-h="44px"></i>
						<i class="bone" data-shape="block" style:--bone-h="44px"></i>
					</div>
				{/snippet}

				{#if closeness}
					<div class="stack">
						{#if rows.length}
							<p>{standingLine(closeness)}</p>
							<div class="scale">
								<dl>
									{#each rows as { tier, score } (tier)}
										<div>
											<dt>{tier}</dt>
											<dd>
												<span class="mono">{written(score)}</span>
												<span class="sr-only">
													{isOver(score) ? 'over the line' : 'under the line'}
												</span>
												<span class="track" aria-hidden="true">
													<i data-over={isOver(score) || undefined} style:left="{placeOf(score)}%"
													></i>
												</span>
											</dd>
										</div>
									{/each}
								</dl>
								<p class="ends mono" aria-hidden="true">
									<span>−1</span><span>the line</span><span>+1</span>
								</p>
							</div>
							<p class="small muted">
								At 0 or above, an account has the label. The scores come from who follows whom, so
								yours can move when other people’s follows do, and it isn’t a number of follows to
								go. Someone under the line can still be
								<a href="{resolve('/about')}#limits">part of the scene</a>.
							</p>
						{:else}
							<p>The labeler has no score for you.</p>
							<p class="small muted">
								It scores the accounts it finds around the simcluster by their follows, so you may
								be outside the part of the network it looks at. It also leaves out some accounts
								that have no label, which may include people who asked it to take theirs off.
							</p>
						{/if}
						<p class="small muted">
							From {@render labeler()}, as of {longDate(closeness.snapshot)}. Only you see this
							here.
						</p>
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

	.scale {
		display: grid;
		gap: 6px;
		padding: 4px 0;
	}

	dl {
		display: grid;
		gap: 14px;
		margin: 0;
	}

	dl > div {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
	}

	dt {
		font-weight: 600;
	}

	/* The number stands across from the name, and the line is under both. */
	dd {
		display: contents;
	}

	/* The half with the label is filled in, and the line itself crosses the track in the middle. */
	.track {
		position: relative;
		flex: 0 0 100%;
		height: 10px;
		margin-top: 8px;
		background: linear-gradient(to right, var(--surface-subtle) 50%, var(--border-medium) 50%);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-pill);
	}

	.track::before {
		position: absolute;
		inset: -6px auto -6px 50%;
		width: 2px;
		margin-left: -1px;
		content: '';
		background: var(--text-primary);
	}

	/* Where they are: a hollow disc under the line, a filled one over it. */
	.track i {
		position: absolute;
		top: 50%;
		width: 16px;
		height: 16px;
		background: var(--bg-elevated);
		border: 3px solid var(--text-primary);
		border-radius: 50%;
		outline: 2px solid var(--bg-elevated);
		translate: -50% -50%;
	}

	.track i[data-over] {
		background: var(--text-primary);
	}

	.ends {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.ends span:last-child {
		text-align: right;
	}
</style>
