<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { LABELER } from '#lib/atproto/config.ts';
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import { loadGround, type Ground } from '#lib/directory/ground.ts';
	import { communityColor, loadDirectory, longDate } from '#lib/directory/load.ts';
	import type { Directory } from '#lib/directory/members.ts';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { rowsOf, standingLine, written } from './closeness.ts';
	import { scores } from './closeness.svelte.ts';
	import { CROWD, distanceOf, seatsOf, sideOf } from './rings.ts';
	import Rings from './Rings.svelte';

	/**
	 * How close the signed-in person is to the simcluster, by the labeler's
	 * own scores: a card on the Group page (src/routes/group), which is where
	 * someone who isn't invited is told that invitations follow the labels.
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

	/** The Map's accounts, for the crowd in the picture: undefined while they are read, null when they can't be. */
	let map = $state.raw<{ directory: Directory; ground: Ground } | null>();
	$effect(() => {
		if (distance === null || untrack(() => map)) return;
		Promise.all([loadDirectory(), loadGround()]).then(
			([directory, ground]) => (map = ground && { directory, ground }),
			() => (map = null)
		);
	});

	const members = $derived(map?.directory.members ?? []);
	const seats = $derived(
		map
			? seatsOf(
					members.map(({ index, tier }) => ({
						x: map!.ground.x[index],
						y: map!.ground.y[index],
						band: tier === 'simcluster' ? 0 : 1
					})),
					CROWD
				)
			: []
	);
	/** The person's own place in the saved list, or -1. */
	const own = $derived(members.findIndex((member) => member.did === account.did));
	const dots = $derived(
		members.flatMap(({ index, tier, community }) =>
			index === own
				? []
				: [
						{
							...seats[index],
							solid: tier === 'simcluster',
							color: communityColor(map!.directory, community)
						}
					]
		)
	);

	/*
	 * Which side they are on. Someone on the Map has a place there. For
	 * anyone else it is where the people they are mutuals with are, or with no
	 * mutuals there, those they follow or are followed by: read from Bluesky
	 * signed out, as the Directory reads it.
	 */
	$effect(() => {
		if (map && own < 0) relations.want(members.map((member) => member.did));
	});
	const standing = $derived(own < 0 ? members.map(({ did }) => relations.get(did)) : []);
	const mutual = $derived(
		sideOf(seats.filter((_, i) => standing[i]?.following && standing[i]?.followedBy))
	);
	const side = $derived(
		own >= 0
			? sideOf([seats[own]])
			: (mutual ??
					sideOf(seats.filter((_, i) => standing[i]?.following || standing[i]?.followedBy)))
	);
	const arrived = $derived(
		map !== undefined &&
			standing.every((relation, i) => relation || relations.failed(members[i].did))
	);
</script>

{#snippet labeler()}
	<ClientLink href="https://bsky.app/profile/{LABELER.handle}">@{LABELER.handle}</ClientLink>
{/snippet}

{#if account.status === 'in'}
	<section class="card" aria-labelledby="closeness-title">
		<h2 id="closeness-title">How close you are to the simcluster</h2>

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
						{#if distance !== null}<Rings {distance} {side} {dots} {arrived} />{/if}
						<div class="stack">
							{#if rows.length}
								<p class="says">{standingLine(closeness)}</p>
								<p class="small">
									The middle is where people are most tied together by who follows whom, so your
									place can move when other people’s follows do. Someone outside both lines can
									still be <a href="{resolve('/about')}#limits">part of the scene</a>.
								</p>
								<dl class="small">
									{#each rows as { tier, score } (tier)}
										<div>
											<dt>Your {tier} score</dt>
											<dd class="mono">{written(score)}</dd>
										</div>
									{/each}
								</dl>
								{#if map && distance !== null}
									<p class="small muted">
										The dots are the {members.length} accounts that had a label on
										{longDate(map.directory.gathered)}, on the sides and in the colours they have on
										the <a href={resolve('/map')}>Map</a>.
										{#if own < 0 && arrived && side !== null}
											You’re on the side your {mutual === null
												? 'follows and followers'
												: 'mutuals'} there lean to.
										{/if}
									</p>
								{/if}
								<p class="small muted">
									A score goes from −1 to 1, and at 0 you’re on the line. From {@render labeler()},
									as of {longDate(closeness.snapshot)}. Only you see yours here.
								</p>
							{:else}
								<p>The labeler has no score for you.</p>
								<p class="small muted">
									It scores the accounts it finds around the simcluster by their follows, so you may
									be outside the part of the network it looks at. It also leaves out some accounts
									that have no label, which may include people who asked it to take theirs off.
								</p>
								<p class="small muted">
									From {@render labeler()}, as of {longDate(closeness.snapshot)}. Only you see this
									here.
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
