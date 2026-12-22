<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count, hostOf, timeAgo } from '#lib/data/text.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fresh, moved } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import type { Comment, Direction, Post } from './community.ts';
	import { mostVotes, splitBar, talkersOf, tintOf } from './layout.ts';
	import Votes from './Votes.svelte';

	/**
	 * The redth.at room's posts as a ledger: a line to a post, in columns,
	 * for reading down, as the directory has one for its accounts
	 * (src/lib/directory/Ledger.svelte). In a wide window it is a table: the
	 * post's place in the order, on a tint that says how hot it is; its
	 * votes; its title, with who posted it, when and where its link goes;
	 * its topic; its ups and downs as a bar; who is talking in it; and when
	 * the last word was said. Each line is two of the paper's cells tall. A
	 * narrower window drops the bar, and then the last word.
	 *
	 * On a phone a line is the votes and, beside them, the place, the topic,
	 * the title and who posted it. The arrows are on the list itself, so a
	 * post can be voted on with a thumb without opening it.
	 *
	 * A post from someone hidden from the member is a stub: what it is, with
	 * no title, votes or bar.
	 */
	let {
		posts,
		comments,
		heat,
		linkTo,
		vote
	}: {
		/** The posts to list, in the order picked. */
		posts: Post[];
		/** Each post's comments, by the post's id. */
		comments: ReadonlyMap<string, Comment[]>;
		/** Each post's place among the hottest, by its id (`heatOf` in ./layout.ts). */
		heat: ReadonlyMap<string, number>;
		linkTo: (id: string) => string;
		vote: (post: Post) => (direction: Direction | null) => Promise<boolean>;
	} = $props();

	const most = $derived(mostVotes(posts));

	const siteOf = (post: Post) =>
		post.embed?.kind === 'link' || post.embed?.kind === 'article' ? hostOf(post.embed.uri) : null;
	const picturesIn = (post: Post) => (post.embed?.kind === 'images' ? post.embed.images.length : 0);
</script>

{#snippet speech()}
	<svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M2.5 4.5A1.5 1.5 0 0 1 4 3h8a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 12 11H7.5l-3 2.5V11H4a1.5 1.5 0 0 1-1.5-1.5z"
		/>
	</svg>
{/snippet}

<!-- What stands in for the ledger until the posts are read: its headings in a wide window, and lines of bones. -->
{#snippet bones(phone: boolean)}
	{#if phone}
		<div class="card rows" aria-hidden="true">
			{#each [72, 54, 84, 62, 76] as w (w)}
				<div class="row">
					<span class="v"><i class="bone" data-shape="block" style:--bone-w="24px"></i></span>
					<span class="main">
						<i class="bone" style:--bone-w="5em"></i>
						<i class="bone" style:--bone-w="{w}%"></i>
						<i class="bone" style:--bone-w="8em"></i>
					</span>
				</div>
			{/each}
		</div>
	{:else}
		<div class="wrap" aria-hidden="true">
			<div class="card sheet">
				<table class="ledger">
					<thead>
						<tr>
							<th class="no">No.</th>
							<th class="votes">Votes</th>
							<th class="post">Post</th>
							<th class="topic">Topic</th>
							<th class="split">Ups and downs</th>
							<th class="talking">Talking</th>
							<th class="last">Last word</th>
						</tr>
					</thead>
					<tbody>
						{#each [62, 78, 48, 70, 56] as w (w)}
							<tr>
								<td class="no"><i class="bone" style:--bone-w="1.2em"></i></td>
								<td class="votes"><i class="bone" style:--bone-w="4.5em"></i></td>
								<td class="post">
									<i class="bone" style:--bone-w="{w}%"></i>
									<i class="bone" style:--bone-w="11em"></i>
								</td>
								<td class="topic"><i class="bone" style:--bone-w="3.5em"></i></td>
								<td class="split"><i class="bone" style:--bone-w="80%"></i></td>
								<td class="talking"><i class="bone" style:--bone-w="5em"></i></td>
								<td class="last"><i class="bone" style:--bone-w="4em"></i></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
{/snippet}

{#if display.phone}
	<ul class="card rows" aria-label="Posts">
		{#each posts as post, i (post.id)}
			{const why = $derived(hidden.veilOf(post))}
			<li
				class="row"
				style:--tint={tintOf(heat.get(post.id))}
				animate:moved={{ i }}
				in:fresh={{ parted: true }}
			>
				<span class="v">
					{#if !why}<Votes tally={post.tally} what="“{post.title}”" vote={vote(post)} />{/if}
				</span>
				<a class="main" href={linkTo(post.id)}>
					<span class="kicker">
						<span class="place mono">No. {i + 1}</span>
						{#each why ? [] : post.topics.slice(0, 1) as name (name)}
							<span class="pill" data-topic>{name}</span>
						{/each}
					</span>
					<span class="t" data-veiled={why || undefined}>
						{why ? sayVeiled(why, 'post') : post.title}
					</span>
					<span class="meta mono">
						{#if !why}<span class="who">{handleName(post.by.id)}</span> ·{/if}
						<span>{timeAgo(why ? post.last : post.at, clock.now)}</span>
						<span class="talk">
							{@render speech()}{post.comments.toLocaleString()}<span class="sr-only">
								{post.comments === 1 ? 'comment' : 'comments'}
							</span>
						</span>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<div class="wrap">
		<div class="card sheet">
			<table class="ledger">
				<thead>
					<tr>
						<th class="no" scope="col">No.</th>
						<th class="votes" scope="col">Votes</th>
						<th class="post" scope="col">Post</th>
						<th class="topic" scope="col">Topic</th>
						<th class="split" scope="col">Ups and downs</th>
						<th class="talking" scope="col">Talking</th>
						<th class="last" scope="col">Last word</th>
					</tr>
				</thead>
				<tbody>
					{#each posts as post, i (post.id)}
						{const why = $derived(hidden.veilOf(post))}
						{const site = $derived(why ? null : siteOf(post))}
						{const shots = $derived(why ? 0 : picturesIn(post))}
						{const talkers = $derived(talkersOf(comments.get(post.id)))}
						{const bar = $derived(splitBar(post.tally, most))}
						<tr
							style:--tint={tintOf(heat.get(post.id))}
							animate:moved={{ i }}
							in:fresh={{ parted: true }}
						>
							<td class="no"><span class="display">{i + 1}</span></td>
							<td class="votes">
								{#if !why}
									<Votes tally={post.tally} what="“{post.title}”" vote={vote(post)} row />
								{/if}
							</td>
							<td class="post">
								<a class="t" href={linkTo(post.id)} data-veiled={why || undefined}>
									{why ? sayVeiled(why, 'post') : post.title}
								</a>
								<span class="meta">
									{#if why}
										<span class="mono">{timeAgo(post.last, clock.now)}</span>
									{:else}
										<Byline by={post.by} at={post.at} handle />
										{#if site}<span class="mono host">{site}</span>{/if}
										{#if shots}<span class="mono">{count(shots, 'picture')}</span>{/if}
									{/if}
								</span>
							</td>
							<td class="topic">
								{#each why ? [] : post.topics.slice(0, 1) as name (name)}
									<span class="pill" data-topic>{name}</span>
								{/each}
							</td>
							<td class="split">
								{#if !why && post.tally.up + post.tally.down > 0}
									<span class="bar" aria-hidden="true">
										{#if post.tally.up}<i class="up" style:width="{bar.up}%"></i>{/if}
										{#if post.tally.down}<i class="down" style:width="{bar.down}%"></i>{/if}
									</span>
									<span class="mono figures">
										{post.tally.up.toLocaleString()} up · {post.tally.down.toLocaleString()} down
									</span>
								{:else if !why}
									<span class="mono figures">No votes yet</span>
								{/if}
							</td>
							<td class="talking">
								{#if talkers.length}
									<span class="discs" aria-hidden="true">
										{#each talkers.slice(0, 3) as who (who.id)}
											<Disc author={who} size={22} />
										{/each}
										{#if talkers.length > 3}<span class="more">+{talkers.length - 3}</span>{/if}
									</span>
								{/if}
								<span class="mono figures">{count(post.comments, 'comment')}</span>
							</td>
							<td class="last">
								<time
									class="mono figures"
									datetime={new Date(post.last).toISOString()}
									title={new Date(post.last).toLocaleString()}
								>
									{timeAgo(post.last, clock.now)}
								</time>
								{#if talkers.length}
									<span class="mono figures faint">{handleName(talkers[0].id)}</span>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
{/if}

<style>
	/* The ledger's width decides which columns it has, so it is a container. */
	.wrap {
		container: redthat-ledger / inline-size;
	}

	/* The card the table is on. Its corners are kept by clipping, which leaves the headings free to stay in view. */
	.sheet {
		overflow: clip;
	}

	/*
	 * Columns a whole number of cells wide, the post taking what is left, so
	 * the rules between them run down the paper's own lines. The headings
	 * are a cell tall and a line two, and each line's rule is drawn inside
	 * it, so the lines keep to the paper's too.
	 */
	.ledger {
		width: 100%;
		table-layout: fixed;
		border-spacing: 0;
		border-collapse: separate;
	}

	th,
	td {
		box-sizing: border-box;
		padding: 0 10px;
		text-align: left;
		vertical-align: middle;
		overflow: hidden;
	}

	th + th,
	td + td {
		box-shadow: inset 1px 0 0 var(--border-subtle);
	}

	th {
		position: sticky;
		top: var(--room-top);
		z-index: 2;
		height: var(--cell);
		font-family: var(--font-mono);
		font-variation-settings: var(--mono-axes);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-tertiary);
		white-space: nowrap;
		text-overflow: ellipsis;
		background: var(--bg-secondary);
	}

	td {
		height: calc(var(--cell) * 2);
		border-top: 1px solid var(--border-subtle);
	}

	.no {
		width: calc(var(--cell) * 2);
	}

	.votes,
	.topic,
	.talking,
	.last {
		width: calc(var(--cell) * 3);
	}

	.split {
		width: calc(var(--cell) * 4);
	}

	@media (hover: hover) {
		tbody tr:has(.t:hover) td:not(.no) {
			background: var(--bg-secondary);
		}
	}

	/* The place in the order, on the post's tint: the hotter the post, the deeper. */
	td.no {
		text-align: center;
		background: color-mix(
			in srgb,
			var(--room) calc(var(--tile-mix) * var(--tint, 0.45)),
			var(--bg-elevated)
		);
	}

	td.no .display {
		font-size: 1.5rem;
		line-height: 1;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	td.post {
		padding-block: 6px;
	}

	.t {
		display: -webkit-box;
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.25;
		color: var(--text-primary);
		text-decoration: none;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	@media (hover: hover) {
		a.t:hover {
			text-decoration: underline;
			text-decoration-color: var(--room);
			text-underline-offset: 3px;
		}
	}

	.t[data-veiled] {
		font-size: 0.92rem;
		font-weight: 400;
		color: var(--text-tertiary);
	}

	/* Who posted it and when, and after them where its link goes and how many pictures it has, on one line. */
	td .meta {
		display: flex;
		align-items: baseline;
		gap: 0 12px;
		margin-top: 3px;
		font-size: 0.86rem;
		color: var(--text-tertiary);
		white-space: nowrap;
		overflow: hidden;
	}

	td .meta :global(.byline) {
		flex: none;
		flex-wrap: nowrap;
		font-size: 0.86rem;
	}

	td .meta .mono {
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.host {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The spaces in the mono are drawn in, as they are on the room's other topic pills. */
	.pill[data-topic] {
		max-width: 100%;
		word-spacing: -0.3em;
		color: var(--text-primary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		border-color: var(--room);
	}

	.figures {
		display: block;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.faint {
		color: var(--text-tertiary);
	}

	/*
	 * The votes as one bar in the room's ink: the ups filled, the downs an
	 * outline, a gap between them. The post with the most votes has a bar the
	 * column's width, and the rest are as long as their share of that.
	 */
	.bar {
		display: flex;
		gap: 2px;
		height: 10px;
		margin-bottom: 6px;
	}

	.bar i {
		flex: none;
		box-sizing: border-box;
		min-width: 3px;
		border-radius: 2px;
	}

	.bar .up {
		background: var(--room);
	}

	.bar .down {
		border: 1.5px solid var(--room);
	}

	.discs {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-bottom: 5px;
	}

	.more {
		margin-left: 2px;
		font-size: 12px;
		font-weight: 700;
		color: var(--text-secondary);
	}

	/* Narrower than the whole sheet: the bar gives way first, and then the last word. */
	@container redthat-ledger (max-width: 940px) {
		.split {
			display: none;
		}
	}

	@container redthat-ledger (max-width: 780px) {
		.last {
			display: none;
		}
	}

	/* ── A phone: a line to a post, the votes down its left. ── */

	.rows {
		overflow: clip;
	}

	.row {
		display: grid;
		grid-template-columns: 56px minmax(0, 1fr);
		min-height: calc(var(--cell) * 2.5);
	}

	.row + .row {
		border-top: 1px solid var(--border-subtle);
	}

	/* The votes, on the post's tint. A stub has the tint and no votes. */
	.v {
		display: grid;
		place-items: center;
		background: color-mix(
			in srgb,
			var(--room) calc(var(--tile-mix) * var(--tint, 0.45)),
			var(--bg-elevated)
		);
		border-right: 1px solid var(--border-subtle);
	}

	.main {
		display: grid;
		gap: 3px;
		align-content: center;
		min-width: 0;
		padding: 8px 12px;
		color: inherit;
		text-decoration: none;
	}

	.kicker {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.place {
		flex: none;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 700;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.kicker .pill {
		padding-block: 1px;
	}

	.main .t {
		font-size: 0.96rem;
	}

	.main .meta {
		display: flex;
		align-items: center;
		gap: 0 6px;
		min-width: 0;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		white-space: nowrap;
	}

	.who {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.talk {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
		margin-left: auto;
		padding-left: 8px;
		color: var(--text-secondary);
	}

	.icon path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linejoin: round;
	}

	/* Not yet read: the bones keep each line's height. */
	div.row .main {
		gap: 8px;
	}
</style>
