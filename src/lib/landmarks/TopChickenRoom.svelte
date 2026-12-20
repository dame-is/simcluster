<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';
	import { wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import Columns from './Columns.svelte';
	import { loadMembers, type Members } from './directory.ts';
	import {
		dayMonth,
		fmt,
		monthName,
		monthShort,
		ordinal,
		profileLink,
		shortDate
	} from './format.ts';
	import type { Live } from './live.ts';
	import PostCard from './PostCard.svelte';
	import {
		chickens,
		median,
		missedDays,
		postLink,
		records,
		reigns,
		type Crown,
		type TopChickenFile
	} from './topChicken.ts';
	import Who from './Who.svelte';

	/** The Top Chicken room: the reigning chicken, the record, everyone crowned and how it works. */
	let { file }: { file: Live<TopChickenFile> } = $props();

	let members = $state<Members>();
	loadMembers().then(
		(m) => (members = m),
		() => {}
	);

	const crowns = $derived(file.crowns);
	const reigning = $derived(crowns.at(-1));
	const ranked = $derived(chickens(crowns));
	const byDid = $derived(new Map(ranked.map((c) => [c.did, c])));
	const record = $derived(
		crowns.reduce<Crown | undefined>((a, b) => (!a || b.likes > a.likes ? b : a), undefined)
	);
	const history = $derived(records(crowns));
	const longest = $derived(reigns(crowns));
	const middle = $derived(median(crowns.map((c) => c.likes)));
	const missed = $derived(missedDays(crowns));
	const biggest = $derived([...crowns].sort((a, b) => b.likes - a.likes).slice(0, 10));

	let everyone = $state(false);
	const FIRST = 15;
	const listed = $derived(everyone ? ranked : ranked.slice(0, FIRST));

	$effect(() => {
		wantProfiles([
			...(reigning ? [reigning.did] : []),
			...listed.map((c) => c.did),
			...biggest.map((c) => c.did)
		]);
	});

	/** A tick under the chart where each month starts. */
	const ticks = $derived.by(() => {
		const out: { at: number; label: string }[] = [];
		let last = '';
		crowns.forEach((crown, i) => {
			const month = crown.at.slice(0, 7);
			if (month !== last) out.push({ at: i, label: monthShort(month) });
			last = month;
		});
		return out;
	});

	/** Every crown by month, newest month first: the chart's numbers as a list. */
	const months = $derived.by(() => {
		const by = new Map<string, Crown[]>();
		for (const crown of crowns) {
			const key = crown.at.slice(0, 7);
			by.set(key, [...(by.get(key) ?? []), crown]);
		}
		return [...by.entries()].reverse();
	});

	const nth = (crown: Crown) => (byDid.get(crown.did)?.crowns.indexOf(crown) ?? 0) + 1;
	const firstDay = $derived(crowns[0] ? shortDate(crowns[0].at) : '');
</script>

{#if reigning}
	<section class="reign card" aria-labelledby="reign-title">
		<div class="crowned">
			<h2 id="reign-title" class="display">The reigning Top Chicken</h2>
			<Who did={reigning.did} handle={reigning.handle} {members} size={56} line={false} />
			<p class="why">
				Crowned {timeAgo(Date.parse(reigning.at), clock.now)} for a post with
				<strong>{fmt(reigning.likes)} likes</strong>.
				{#if nth(reigning) > 1}It is their {ordinal(nth(reigning))} crown.{:else}Their first crown.{/if}
			</p>
			{#if reigning.posted && reigning.pool}
				<p class="small muted">
					{fmt(reigning.posted)} of the {fmt(reigning.pool)} accounts in the running posted that day,
					{fmt(reigning.posts ?? 0)} posts in all.
				</p>
			{/if}
			<p class="small">
				<a
					href={client.link(postLink(reigning.post) ?? profileLink(file.bot))}
					rel="noopener noreferrer"
				>
					The announcement
				</a>
			</p>
		</div>
		<div class="winning">
			{#if reigning.win}
				<PostCard uri={reigning.win} handle={reigning.handle} {members} />
			{/if}
		</div>
	</section>
{/if}

<dl class="tiles">
	<div class="tile">
		<dt>Crowns</dt>
		<dd class="display">{fmt(crowns.length)}</dd>
		<p class="small muted">Since {firstDay}</p>
	</div>
	<div class="tile">
		<dt>Chickens</dt>
		<dd class="display">{fmt(ranked.length)}</dd>
		<p class="small muted">
			{fmt(ranked.filter((c) => c.crowns.length > 1).length)} crowned more than once
		</p>
	</div>
	{#if record}
		<div class="tile">
			<dt>The record</dt>
			<dd class="display">{fmt(record.likes)}</dd>
			<p class="small muted">@{record.handle}, {shortDate(record.at)}</p>
		</div>
	{/if}
	<div class="tile">
		<dt>A typical crown</dt>
		<dd class="display">{fmt(middle)}</dd>
		<p class="small muted">likes: half the crowns had more, half fewer</p>
	</div>
	{#if longest[0]}
		<div class="tile">
			<dt>Longest reign</dt>
			<dd class="display">{longest[0].crowns.length} days</dd>
			<p class="small muted">@{longest[0].handle}, from {dayMonth(longest[0].crowns[0].at)}</p>
		</div>
	{/if}
</dl>

<section class="block card panel" aria-labelledby="likes-title">
	<h3 id="likes-title">Likes on each winning post</h3>
	<Columns
		items={crowns}
		value={(c) => c.likes}
		describe={(c) => `${dayMonth(c.at)} · @${c.handle} · ${fmt(c.likes)} likes`}
		label="Likes on each day’s winning post, {fmt(
			crowns.length
		)} days from {firstDay}. The highest is {fmt(record?.likes ?? 0)}, the middle value {fmt(
			middle
		)}."
		{ticks}
		reference={{ value: middle, label: `typical: ${fmt(middle)}` }}
		unit="likes"
	/>
	<p class="small muted">
		Likes as they stood when the crown was given. Every crown is listed day by day at the foot of
		the room.
	</p>
</section>

<div class="two">
	<section class="block card panel" aria-labelledby="ranked-title">
		<h3 id="ranked-title">Most crowned</h3>
		<ol class="ranked">
			{#each listed as chicken, i (chicken.did)}
				<li>
					<span class="rank mono">{i + 1}</span>
					<Who did={chicken.did} handle={chicken.handle} {members} size={28} />
					<span class="times" title="Crowned {chicken.crowns.length} times">
						<i
							class="bar"
							style:width="{(chicken.crowns.length / ranked[0].crowns.length) * 100}%"
							aria-hidden="true"
						></i>
						<span class="mono">×{chicken.crowns.length}</span>
						<span class="sr-only">crowns</span>
					</span>
					<span class="best mono">best {fmt(chicken.best.likes)}</span>
				</li>
			{/each}
		</ol>
		{#if ranked.length > FIRST}
			<button class="btn" data-size="small" type="button" onclick={() => (everyone = !everyone)}>
				{everyone ? 'Show fewer' : `Show all ${ranked.length}`}
			</button>
		{/if}
	</section>

	<div class="side">
		<section class="block card panel" aria-labelledby="biggest-title">
			<h3 id="biggest-title">Biggest crowns</h3>
			<ol class="biggest">
				{#each biggest as crown (crown.post)}
					<li>
						<span class="likes mono">{fmt(crown.likes)}</span>
						<Who did={crown.did} handle={crown.handle} {members} size={22} />
						{#if crown.win && postLink(crown.win)}
							<a
								class="mono day"
								href={client.link(postLink(crown.win)!)}
								rel="noopener noreferrer"
							>
								{shortDate(crown.at)}
							</a>
						{:else}
							<span class="mono day">{shortDate(crown.at)}</span>
						{/if}
					</li>
				{/each}
			</ol>
		</section>

		<section class="block card panel" aria-labelledby="record-title">
			<h3 id="record-title">The record, each time it was broken</h3>
			<ol class="steps">
				{#each history as crown (crown.post)}
					<li>
						<span class="mono">{shortDate(crown.at)}</span>
						<span>@{crown.handle}</span>
						<span class="mono likes">{fmt(crown.likes)}</span>
					</li>
				{/each}
			</ol>
			{#if file.labels[record?.did ?? ''] === 'tiptop-chicken'}
				<p class="small muted">The labeler calls the holder the Tiptop Chicken.</p>
			{/if}
		</section>
	</div>
</div>

<section class="block card panel about" aria-labelledby="about-title">
	<h3 id="about-title">How it works</h3>
	<div class="prose">
		<p>
			Once a day, the bot looks at the accounts
			<a href={profileLink('dave.9000ish.uk')} rel="noopener noreferrer">dave</a> follows and the accounts
			that follow him, leaves out anyone with 7,000 followers or more (the Grace Limit) and crowns the
			most-liked post of the day. In dave’s words, it is “a daily ranking based off Grace saying ‘gm top
			chickens’ in 2024”, with the “top liked post in 24 hour period with 12 hour outcome”.
		</p>
		<p>
			It started on dave’s own account on May 8, 2026 and moved to
			<a href={profileLink(file.bot)} rel="noopener noreferrer">@topchicken.bsky.social</a> on June
			6. Both are counted here.
			{#if missed.length}
				{missed.length === 1 ? 'One day' : `${missed.length} days`} since the start had no crown announced
				({missed.map((d) => dayMonth(`${d}T00:00:00Z`)).join(', ')}).
			{/if}
		</p>
		<p>
			A labeler by <a href={profileLink('thebadcode.com')} rel="noopener noreferrer">thebadcode</a>,
			<a href={profileLink(file.labeler)} rel="noopener noreferrer">
				@topchicken-labeler.bsky.social
			</a>, puts a label on the reigning Top Chicken, on the holder of the record (the Tiptop
			Chicken) and on everyone who has held the crown (Top Chicken alumni). Subscribe to it on
			Bluesky to see them there.
		</p>
		<p>
			There is also a play-money market on who will be crowned next,
			<a href="https://topchicken.cee.wtf" rel="noopener noreferrer">topchicken.cee.wtf</a>, by
			<a href={profileLink('cee.wtf')} rel="noopener noreferrer">cee</a>.
		</p>
	</div>
	<p class="small muted">
		Read from the bots’ posts on Bluesky{file.live
			? ', up to today'
			: `, as of ${shortDate(file.gathered)}`}. The labels are as the labeler gave them on {shortDate(
			file.gathered
		)}.
	</p>
</section>

<details class="block card panel every">
	<summary><h3>Every crown, day by day</h3></summary>
	{#each months as [month, list] (month)}
		<table>
			<caption class="mono">{monthName(month)}</caption>
			<thead>
				<tr><th scope="col">Day</th><th scope="col">Top Chicken</th><th scope="col">Likes</th></tr>
			</thead>
			<tbody>
				{#each [...list].reverse() as crown (crown.post)}
					<tr>
						<td class="mono">{dayMonth(crown.at)}</td>
						<td>
							{#if crown.win && postLink(crown.win)}
								<a href={client.link(postLink(crown.win)!)} rel="noopener noreferrer">
									@{crown.handle}
								</a>
							{:else}
								@{crown.handle}
							{/if}
						</td>
						<td class="mono num">{fmt(crown.likes)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/each}
</details>

<style>
	.reign {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		gap: 24px 32px;
		padding: 24px;
		border-top: 4px solid var(--room);
	}

	.crowned {
		display: grid;
		align-content: start;
		gap: 14px;
	}

	h2 {
		font-size: 1.5rem;
	}

	.why {
		max-width: 40ch;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 5), 1fr));
		gap: var(--u);
		margin-top: var(--cell);
	}

	.tile {
		display: grid;
		align-content: start;
		gap: 2px;
		padding: 14px 16px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.tile dt {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	.tile dd {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.block {
		display: grid;
		gap: 14px;
		align-content: start;
		margin-top: var(--cell);
	}

	.two {
		display: grid;
		grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
		gap: 0 var(--cell);
	}

	.ranked,
	.biggest,
	.steps {
		display: grid;
	}

	.ranked li,
	.biggest li,
	.steps li {
		display: grid;
		align-items: center;
		gap: 12px;
		min-height: 44px;
		padding: 4px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.ranked li {
		grid-template-columns: 2ch minmax(0, 1fr) auto 9ch;
	}

	.rank {
		color: var(--text-tertiary);
		text-align: right;
	}

	.times {
		display: grid;
		grid-template-columns: calc(var(--cell) * 2.5) 4ch;
		gap: 8px;
		align-items: center;
		font-weight: 600;
	}

	.times .mono {
		text-align: right;
	}

	/* How many crowns, against the most anyone has: a thin bar from the left. */
	.bar {
		justify-self: start;
		min-width: 4px;
		height: 8px;
		background: var(--room);
		border-radius: 0 4px 4px 0;
	}

	.best {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-align: right;
	}

	.biggest li {
		grid-template-columns: 6ch minmax(0, 1fr) auto;
	}

	.likes {
		font-weight: 600;
		text-align: right;
	}

	.day {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.steps li {
		grid-template-columns: 13ch minmax(0, 1fr) auto;
		min-height: 36px;
		font-size: 0.92rem;
	}

	.steps .mono:first-child {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.prose {
		display: grid;
		gap: 12px;
		max-width: 68ch;
	}

	.every summary {
		cursor: pointer;
		list-style-position: outside;
		margin-left: 1.2em;
	}

	.every summary h3 {
		display: inline;
	}

	.every table {
		width: 100%;
		max-width: 560px;
		margin-top: 12px;
		border-collapse: collapse;
		font-size: 0.92rem;
	}

	caption {
		padding: 8px 0 4px;
		text-align: left;
		color: var(--text-tertiary);
		font-size: calc(0.86rem * var(--mono-scale));
	}

	th {
		font-size: 0.8rem;
		font-weight: 600;
		text-align: left;
		color: var(--text-tertiary);
	}

	th:last-child,
	.num {
		text-align: right;
	}

	td,
	th {
		padding: 5px 8px 5px 0;
		border-top: 1px solid var(--border-subtle);
	}

	td.mono {
		font-size: calc(0.9rem * var(--mono-scale));
	}

	@media (max-width: 900px) {
		.reign,
		.two {
			grid-template-columns: minmax(0, 1fr);
		}

		.reign {
			padding: 16px;
		}
	}

	@media (max-width: 520px) {
		.ranked li {
			grid-template-columns: 2ch minmax(0, 1fr) auto;
		}

		.best {
			display: none;
		}

		.times {
			grid-template-columns: var(--cell) 4ch;
		}
	}
</style>
