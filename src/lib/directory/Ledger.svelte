<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import type { Directory, Member, Order } from './members.ts';

	export { bones };

	/** Whether there is someone signed in, for whom the ledger has a column of its own. */
	const standingOf = () => account.status === 'in' && !!account.did;

	/** What the headings need to put the ledger in order: which way it is sorted, and the buttons. */
	type Sorting = {
		sortOf: (by: Order) => 'ascending' | 'descending' | undefined;
		sorter: Snippet<[Order, string]>;
	};
</script>

<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import CrownCount from '#lib/landmarks/CrownCount.svelte';
	import { crownsOf } from '#lib/landmarks/crowns.svelte.ts';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import { standingWord } from '#lib/relations/read.ts';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import Avatar from './Avatar.svelte';
	import Joined from './Joined.svelte';
	import { cardNumber, communityColor, compactCount } from './load.ts';
	import { profiles, shown, unread } from './profiles.svelte.ts';
	import Tier from './Tier.svelte';

	/**
	 * The directory as a ledger: one line to an account, in columns, for
	 * reading down. Each line is a cell high, so the lines sit on the paper's
	 * own. The number (with the seal of anyone who has joined the group,
	 * where a member is looking), the name and the handle, the label, the
	 * communities, the mutuals here and the followers Bluesky counts; and for
	 * someone signed in, how the account stands with them, with a button to
	 * follow it.
	 *
	 * The headings stay at the top of the window while the ledger scrolls
	 * under them. Given `onorder`, the number, the handle and the mutuals are
	 * buttons that put the ledger in that order, as the menu over the list
	 * does.
	 *
	 * In a narrower window some columns give way: first the handle, which
	 * goes under the name; then the label and the followers, and the
	 * communities shorten to the finest one. A page of these is a few
	 * thousand elements, so `ready` says which lines to make yet (People
	 * makes them a batch to a frame); one not made yet is an empty line of
	 * the same height.
	 *
	 * It is a table to a screen reader, though it is laid out with grids, so
	 * that each line can be a link from end to end and be left unpainted
	 * while it is out of the window.
	 */
	let {
		directory,
		members,
		ready = () => true,
		order,
		onorder
	}: {
		directory: Directory;
		members: Member[];
		ready?: (at: number, did: string) => boolean;
		order?: Order;
		onorder?: (order: Order) => void;
	} = $props();

	const standing = $derived(standingOf());

	const sortOf = (by: Order) =>
		order === by ? (by === 'mutuals' ? 'descending' : 'ascending') : undefined;
</script>

<!-- A heading that puts the ledger in its order, where the page lets it. -->
{#snippet sorter(by: Order, label: string)}
	{#if onorder}
		<button
			class="sort"
			type="button"
			data-on={order === by ? '' : undefined}
			onclick={() => onorder(by)}
		>
			{label}
			<svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true">
				{#if by === 'mutuals'}
					<path d="m2 3.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" />
				{:else}
					<path d="m2 6.5 3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.6" />
				{/if}
			</svg>
		</button>
	{:else}
		{label}
	{/if}
{/snippet}

<!-- The headings. With `sorting` they are a table's, and some put it in order; without, a picture of them. -->
{#snippet head(sorting?: Sorting)}
	<div class="row head" role={sorting ? 'row' : undefined}>
		<span
			class="cell no"
			role={sorting ? 'columnheader' : undefined}
			aria-sort={sorting?.sortOf('number')}
		>
			{#if sorting}{@render sorting.sorter('number', 'No.')}{:else}No.{/if}
		</span>
		<span class="cell name" role={sorting ? 'columnheader' : undefined}>Name</span>
		<span
			class="cell handle"
			role={sorting ? 'columnheader' : undefined}
			aria-sort={sorting?.sortOf('name')}
		>
			{#if sorting}{@render sorting.sorter('name', 'Handle')}{:else}Handle{/if}
		</span>
		<span class="cell labelled" role={sorting ? 'columnheader' : undefined}>Label</span>
		<span class="cell place" role={sorting ? 'columnheader' : undefined}>Community</span>
		<span
			class="cell mutuals num"
			role={sorting ? 'columnheader' : undefined}
			aria-sort={sorting?.sortOf('mutuals')}
		>
			{#if sorting}{@render sorting.sorter('mutuals', 'Mutuals')}{:else}Mutuals{/if}
		</span>
		<span class="cell followers num" role={sorting ? 'columnheader' : undefined}>Followers</span>
		{#if standingOf()}<span class="cell you" role={sorting ? 'columnheader' : undefined}>
				<span class="words">You and them</span>
			</span>{/if}
	</div>
{/snippet}

<!-- What stands in for the ledger before there is a list to fill it: its headings, and lines of bones. -->
{#snippet bones(rows: number)}
	<div class="wrap">
		<div class="ledger" data-you={standingOf() ? '' : undefined} aria-hidden="true">
			{@render head()}
			{#each { length: rows }, i (i)}
				<div class="row">
					<span class="cell no"><i class="bone" style:--bone-w="2em"></i></span>
					<span class="cell name">
						<i class="bone" data-shape="block" style:--bone-w="24px" style:--bone-h="24px"></i>
						<i class="bone" style:--bone-w="{6 + ((i * 7) % 5)}em"></i>
					</span>
					<span class="cell handle">
						<i class="bone" style:--bone-w="{7 + ((i * 3) % 5)}em"></i>
					</span>
					<span class="cell labelled"><i class="bone" style:--bone-w="6em"></i></span>
					<span class="cell place"><i class="bone" style:--bone-w="5em"></i></span>
					<span class="cell mutuals num"><i class="bone" style:--bone-w="2em"></i></span>
					<span class="cell followers num"><i class="bone" style:--bone-w="2.6em"></i></span>
					{#if standingOf()}<span class="cell you"></span>{/if}
				</div>
			{/each}
		</div>
	</div>
{/snippet}

<div class="wrap">
	<div class="ledger" role="table" aria-label="Accounts" data-you={standing ? '' : undefined}>
		<div class="group head-group" role="rowgroup">{@render head({ sortOf, sorter })}</div>
		<div class="group" role="rowgroup">
			{#each members as member, at (member.did)}
				{#if ready(at, member.did)}
					{const profile = $derived(shown(profiles.get(member.did)))}
					{const pending = $derived(unread(member.did))}
					{const name = $derived(profile?.displayName?.trim() || member.handle)}
					{const chicken = $derived(crownsOf(member.did))}
					{const tag = $derived(
						account.did === member.did ? 'You' : standingWord(relations.get(member.did))
					)}
					{const error = $derived(relations.error(member.did))}
					<div class="row" role="row" style:--c={communityColor(directory, member.community)}>
						<span class="cell no" role="cell">
							<span class="ref">
								{cardNumber(member.number)}{#if group.roster?.has(member.did)}<Joined />{/if}
							</span>
							{#if member.path.length}
								<span class="where">
									<span class="sr-only">Community</span>
									{member.path.at(-1)}
								</span>
							{/if}
						</span>
						<span class="cell name" role="cell">
							<Avatar
								did={member.did}
								{name}
								src={profile?.avatar}
								size={24}
								shape="photo"
								{pending}
							/>
							<span class="who">
								<a class="open" href={resolve('/directory/[account]', { account: member.slug })}>
									{#if pending}
										<span class="sr-only">{member.handle}</span>
										<i class="bone" style:--bone-w="7em" aria-hidden="true"></i>
									{:else}
										<span in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>
											{name}
										</span>
									{/if}
								</a>
								<span class="under mono">
									@{member.handle}{#if tag}<span class="tag"> · {tag}</span>{/if}
								</span>
							</span>
							{#if chicken}<span class="crown mono">
									<CrownCount count={chicken.crowns.length} />
								</span>{/if}
						</span>
						<span class="cell handle mono" role="cell">@{member.handle}</span>
						<span class="cell labelled mono" role="cell"><Tier {directory} {member} /></span>
						<span class="cell place mono" role="cell">
							{#each member.path as step, at (step)}
								{const finest = $derived(at === member.path.length - 1)}
								{#if at}<span class="in" aria-hidden="true">›</span>{/if}
								<span class={{ step: true, finest }}>{step}</span>
							{/each}
						</span>
						<span class="cell mutuals num mono" role="cell">{member.mutuals}</span>
						<span class="cell followers num mono" role="cell">
							{#if pending}
								<i class="bone" style:--bone-w="2.6em" aria-hidden="true"></i>
							{:else if profile}
								{compactCount(profile.followersCount ?? 0)}
							{:else}
								<span class="faint" title="No profile to count from">–</span>
							{/if}
						</span>
						{#if standing}
							<span class="cell you" role="cell">
								<span class="follow">
									<FollowButton did={member.did} handle={member.handle} compact />
								</span>
								{#if error}
									<span class="error mono" role="status" title={error}>{error}</span>
								{:else if tag}
									<span class="tag mono">{tag}</span>
								{/if}
							</span>
						{/if}
					</div>
				{:else}
					<div class="row" aria-hidden="true"></div>
				{/if}
			{/each}
		</div>
	</div>
</div>

<style>
	/*
	 * The ledger's width decides which columns it has, so it is a container.
	 * Every line is a grid with the same columns (--cols), which is what
	 * keeps them in step with each other and with the headings.
	 */
	.wrap {
		container: ledger / inline-size;
	}

	.ledger {
		--no: calc(var(--cell) * 1.5);
		--label: calc(var(--cell) * 2.6);
		--place: calc(var(--cell) * 2.6);
		--mutuals: calc(var(--cell) * 2.2);
		--followers: calc(var(--cell) * 2.2);
		--you: calc(var(--cell) * 3.9);
		--cols: var(--no) minmax(0, 1.3fr) minmax(0, 1fr) var(--label) var(--place) var(--mutuals)
			var(--followers);
		--pad: 10px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.ledger[data-you] {
		--cols: var(--no) minmax(0, 1.3fr) minmax(0, 1fr) var(--label) var(--place) var(--mutuals)
			var(--followers) var(--you);
	}

	/*
	 * A line is a cell high. Its rule is drawn inside it, so it takes no room
	 * and the lines keep to the paper's. A line far from the window is not
	 * laid out until it comes near.
	 */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: var(--cols);
		align-items: center;
		height: var(--cell);
		padding-inline: 4px;
		box-shadow: inset 0 calc(var(--edge) * -1) 0 var(--border-subtle);
		content-visibility: auto;
		contain-intrinsic-size: auto var(--cell);
	}

	.group > .row:last-child {
		box-shadow: none;
	}

	.row:has(.open:hover) {
		background: var(--bg-secondary);
	}

	/* The headings: on the line the card's strip would be, and kept in view while the ledger scrolls. */
	.head-group {
		position: sticky;
		top: var(--room-top);
		z-index: 2;
	}

	.head {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: calc(0.76rem * var(--mono-scale));
		font-variation-settings: var(--mono-axes);
		font-weight: 600;
		color: var(--text-tertiary);
		content-visibility: visible;
		background: var(--bg-secondary);
		border-radius: var(--radius-card) var(--radius-card) 0 0;
	}

	/* A browser gives a button spacing of its own, so the mono's is taken from the heading. */
	.sort {
		display: inline-flex;
		gap: 4px;
		align-items: center;
		padding: 0;
		font: inherit;
		letter-spacing: inherit;
		word-spacing: inherit;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.sort svg {
		opacity: 0.35;
	}

	@media (hover: hover) {
		.sort:hover {
			color: var(--text-primary);
		}
	}

	.sort[data-on] {
		color: var(--text-primary);
	}

	.sort[data-on] svg {
		opacity: 1;
	}

	.cell {
		min-width: 0;
		padding-inline: var(--pad);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.num {
		text-align: right;
	}

	.num .bone {
		margin-left: auto;
	}

	.cell.no {
		display: flex;
		gap: 5px;
		align-items: center;
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: calc(0.84rem * var(--mono-scale));
		font-variation-settings: var(--mono-axes);
		font-weight: 600;
		color: var(--text-secondary);
	}

	.ref {
		display: flex;
		gap: 5px;
		align-items: center;
	}

	/* The finest community, under the number, for a ledger with no room for a column of them. */
	.where {
		display: none;
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 700;
		color: color-mix(in srgb, var(--c) var(--name-mix), var(--text-primary));
	}

	.head .cell {
		display: flex;
		align-items: center;
		height: 100%;
		font-size: inherit;
		font-weight: inherit;
		color: inherit;
	}

	.head .num {
		justify-content: flex-end;
	}

	.crown {
		flex: none;
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.cell.name {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	.who {
		display: grid;
		min-width: 0;
		line-height: 1.2;
	}

	.who > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.open {
		font-size: 0.92rem;
		font-weight: 650;
		color: var(--text-primary);
		text-decoration: none;
	}

	/* The name's link reaches over the whole line. */
	.open::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.open:focus-visible {
		outline: none;
	}

	.open:focus-visible::after {
		outline: 2px solid var(--text-accent);
		outline-offset: -2px;
	}

	/* The handle under the name, for a ledger too narrow to give it a column. */
	.under {
		display: none;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.under .tag {
		display: none;
	}

	.handle,
	.place,
	.mutuals,
	.followers,
	.labelled {
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.handle {
		color: var(--text-tertiary);
	}

	.place {
		font-weight: 600;
		color: var(--text-secondary);
	}

	.in {
		margin-inline: 4px;
		color: var(--text-faint);
	}

	/* The finest community it sits in, in its community's ink, deepened until small type reads in it. */
	.finest {
		font-weight: 700;
		color: color-mix(in srgb, var(--c) var(--name-mix), var(--text-primary));
	}

	.mutuals {
		color: var(--text-primary);
	}

	.followers {
		color: var(--text-secondary);
	}

	.faint {
		color: var(--text-faint);
	}

	.cell.you {
		display: flex;
		gap: 10px;
		align-items: center;
	}

	/*
	 * The follow button is over the link that covers the line, so it can be
	 * pressed. It sits in a box as narrow as the button, named `card` as a
	 * card is, so it shows its icon and not its word.
	 */
	.follow {
		position: relative;
		z-index: 1;
		display: flex;
		flex: none;
		width: 32px;
		container: card / inline-size;
	}

	.follow:empty {
		display: none;
	}

	.tag {
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-primary);
	}

	.error {
		min-width: 0;
		overflow: hidden;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--danger);
		text-overflow: ellipsis;
	}

	/*
	 * Narrower: the handle goes under the name, and the communities' column
	 * gives way. Its finest code says the rest (B4a sits in B4, in B), so
	 * that code alone goes under the number, which has room to spare.
	 */
	@container ledger (max-width: 860px) {
		.ledger {
			--cols: var(--no) minmax(0, 1fr) var(--label) var(--mutuals) var(--followers);
		}

		.ledger[data-you] {
			--cols: var(--no) minmax(0, 1fr) var(--label) var(--mutuals) var(--followers) var(--you);
		}

		.row .cell.handle,
		.row .cell.place {
			display: none;
		}

		.under,
		.where {
			display: block;
		}

		.cell.no {
			display: grid;
			gap: 1px;
			align-content: center;
			line-height: 1.15;
		}
	}

	/*
	 * Narrower still, where the name needs all the room it can get. The
	 * label gives way, and how the account stands with you goes under its
	 * name beside the handle, leaving the follow button a column just its
	 * width, with no words over it.
	 */
	@container ledger (max-width: 720px) {
		.ledger {
			--no: calc(var(--cell) * 1.2);
			--mutuals: calc(var(--cell) * 1.7);
			--followers: calc(var(--cell) * 1.7);
			--you: calc(40px + 2 * var(--pad));
			--pad: 6px;
			--cols: var(--no) minmax(0, 1fr) var(--mutuals) var(--followers);
		}

		.ledger[data-you] {
			--cols: var(--no) minmax(0, 1fr) var(--mutuals) var(--followers) var(--you);
		}

		.row .cell.labelled,
		.cell.you .tag,
		.cell.you .error {
			display: none;
		}

		.under .tag {
			display: inline;
		}

		.follow {
			width: 40px;
		}

		.head .you .words {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}
	}

	/* A phone: the followers go too. */
	@container ledger (max-width: 520px) {
		.ledger {
			--cols: var(--no) minmax(0, 1fr) var(--mutuals);
		}

		.ledger[data-you] {
			--cols: var(--no) minmax(0, 1fr) var(--mutuals) var(--you);
		}

		.row .cell.followers {
			display: none;
		}
	}
</style>
