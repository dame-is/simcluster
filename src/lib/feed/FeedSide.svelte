<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { profiles, shown, wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { fades } from '#lib/ui/fades.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import { actions } from './actions.svelte.ts';
	import FeedChoose from './FeedChoose.svelte';
	import { feed } from './feed.svelte.ts';

	/**
	 * What stands beside the feed in a wide window: whether it is live and how
	 * far back it goes, what to show, signing in to take part, and who has
	 * posted most in what it covers. `tools` leaves out the choosing, which a
	 * thread has no use for.
	 */
	let { tools = true }: { tools?: boolean } = $props();

	const since = $derived(feed.sinceLabel);

	$effect(() => wantProfiles(feed.busiest.map((b) => b.did)));
</script>

<aside class="side" {@attach fades}>
	<section class="status" aria-live="polite">
		<p class="state mono" data-state={feed.status} data-paused={!feed.connected || undefined}>
			<i aria-hidden="true"></i>
			{#if feed.status === 'trouble'}
				{feed.directory ? 'Can’t reach Jetstream' : 'Not loaded'}
			{:else if feed.status === 'catching-up'}
				Catching up
			{:else if !feed.connected}
				Paused while away
			{:else}
				Live
			{/if}
		</p>
		{#if feed.status === 'live' && since}
			<p class="small muted">
				{count(feed.size, 'post or repost', 'posts and reposts')} since {since}{feed.exhausted
					? ', as far back as Jetstream keeps'
					: ''}.
			</p>
		{/if}
	</section>

	{#if tools}<FeedChoose />{/if}

	{#if actions.standing === 'out' && account.status !== 'starting'}
		<SignIn
			line="Sign in to like, repost and reply from here. It all goes to your own Bluesky account."
		/>
	{:else if actions.standing === 'stale' || actions.standing === 'blind'}
		<section class="card you">
			<p>{actions.again}</p>
			<button
				class="btn"
				data-kind="primary"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signInAgain()}
			>
				Sign in again
			</button>
		</section>
	{:else if actions.standing === 'unallowed'}
		<div class="you-off">
			<p class="small muted">
				Signed in as {account.handle ? `@${account.handle}` : account.name}. Liking and reposting
				from here are off for this sign-in, so the Feed shows posts as anyone sees them.
			</p>
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.allowReacting()}
			>
				{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
			</button>
		</div>
	{:else if actions.standing === 'silent'}
		<p class="small muted">{actions.again}</p>
	{:else if actions.standing === 'ok'}
		<p class="small muted">
			Signed in as {account.handle ? `@${account.handle}` : account.name}. What you like, repost or
			reply to here is done in your own Bluesky account, and shows there.
		</p>
	{/if}

	{#if feed.busiest.length}
		<section aria-labelledby="feed-busiest">
			<h3 id="feed-busiest">Posting most{feed.status === 'live' ? ` since ${since}` : ''}</h3>
			<ol class="busiest">
				{#each feed.busiest as { did, posts } (did)}
					{const member = $derived(feed.member(did))}
					{const profile = $derived(
						account.status === 'in' ? profiles.get(did) : shown(profiles.get(did))
					)}
					{#if member && (profile || account.status === 'in')}
						{const name = $derived(profile?.displayName?.trim() || member.handle)}
						<li>
							<a href={resolve('/directory/[account]', { account: member.slug })}>
								<Avatar {did} {name} src={profile?.avatar} size={26} />
								<span class="who">{name}</span>
								<span class="n mono">{posts}</span>
							</a>
						</li>
					{/if}
				{/each}
			</ol>
		</section>
	{/if}

	<p class="small muted about">
		Posts and reposts from every account in the
		<a href={resolve('/directory')}>Directory</a>, read live in your browser from Bluesky’s
		Jetstream, or from microcosm’s when that can’t be reached. Nothing is kept here; the posts stay
		on Bluesky.
	</p>
</aside>

<style>
	.side {
		display: grid;
		gap: 24px;
		align-content: start;
	}

	.state {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: calc(0.92rem * var(--mono-scale));
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.state i {
		position: relative;
		width: 9px;
		height: 9px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.state[data-state='live']:not([data-paused]) i::after {
		position: absolute;
		inset: 0;
		content: '';
		background: inherit;
		border-radius: 50%;
		opacity: 0;
		animation: pulse 2.4s var(--ease-soft) infinite;
	}

	.state[data-state='catching-up'] i,
	.state[data-paused] i {
		background: var(--text-faint);
	}

	.state[data-state='trouble'] i {
		background: var(--danger);
	}

	/* Moved and faded, not a shadow that grows, which would be painted again on every frame. */
	@keyframes pulse {
		0%,
		100% {
			opacity: 0.5;
		}
		50% {
			opacity: 0;
			transform: scale(2.2);
		}
	}

	.status {
		display: grid;
		gap: 6px;
		padding-bottom: 20px;
		border-bottom: 1px solid var(--border-subtle);
	}

	.you {
		display: grid;
		gap: 12px;
		justify-items: start;
		padding: 16px;
	}

	.you-off {
		display: grid;
		gap: 8px;
		justify-items: start;
	}

	.busiest {
		display: grid;
		gap: 2px;
		margin-top: 8px;
	}

	.busiest a {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
		padding: 5px 6px;
		margin: 0 -6px;
		color: var(--text-primary);
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.busiest a:hover {
		background: var(--bg-secondary);
	}

	.who {
		overflow: hidden;
		font-size: 0.92rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.n {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.about {
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}
</style>
