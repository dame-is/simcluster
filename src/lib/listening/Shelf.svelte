<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import type { Members } from '#lib/landmarks/directory.ts';
	import Who from '#lib/landmarks/Who.svelte';
	import Art from './Art.svelte';
	import { player } from './player.svelte.ts';
	import { clockTime, type PlyrTrack } from './plyr.ts';
	import PlayButton from './PlayButton.svelte';

	/**
	 * The music the cluster has made and put up on plyr.fm, to play here.
	 * Pressing a track plays it in the little player, which carries on
	 * through the list and keeps playing in the other rooms.
	 */
	let {
		tracks,
		likes,
		members,
		first = 8
	}: {
		tracks: readonly PlyrTrack[];
		likes: Map<string, string[]>;
		members?: Members;
		first?: number;
	} = $props();

	let order = $state<'new' | 'liked'>('new');
	let all = $state(false);

	const sorted = $derived(
		order === 'new'
			? tracks
			: [...tracks].sort(
					(a, b) => (likes.get(b.uri)?.length ?? 0) - (likes.get(a.uri)?.length ?? 0) || b.at - a.at
				)
	);
	const listed = $derived(all ? sorted : sorted.slice(0, first));
	const makers = $derived(new Set(tracks.map((t) => t.did)).size);
</script>

<div class="shelf">
	<p class="small muted">
		{count(tracks.length, 'track')} by {count(makers, 'person', 'people')} in the cluster. Press one to
		play it here.
	</p>
	<div class="seg" role="group" aria-label="Order">
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={order === 'new'}
			onclick={() => (order = 'new')}
		>
			Newest
		</button>
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={order === 'liked'}
			onclick={() => (order = 'liked')}
		>
			Most liked here
		</button>
	</div>
	<ol class="tracks">
		{#each listed as track (track.uri)}
			{const liked = $derived(likes.get(track.uri)?.length ?? 0)}
			<li class={{ on: player.isLoaded(track) }}>
				<div class="cover">
					<Art candidates={track.image ? [track.image] : []} size={48} covered={track.adult} />
					<PlayButton {track} list={sorted} />
				</div>
				<div class="what">
					<p class="title">
						<a href={track.link} target="_blank" rel="noopener noreferrer">{track.title}</a>
					</p>
					<p class="by small">
						{track.artist || 'Unknown artist'}{track.album ? ` · ${track.album}` : ''}
					</p>
					<p class="meta small">
						<Who
							did={track.did}
							handle={members?.get(track.did)?.handle ?? track.did}
							{members}
							size={16}
						/>
						{#if track.seconds}<span class="mono">{clockTime(track.seconds)}</span>{/if}
						{#if liked}<span
								class="mono"
								title="Liked by {count(liked, 'person', 'people')} in the cluster on plyr.fm"
							>
								♥ {liked}
							</span>{/if}
						{#if track.adult}<span class="pill">Adult</span>{/if}
						<span class="mono when">{timeAgo(track.at, clock.now)}</span>
					</p>
				</div>
			</li>
		{/each}
	</ol>
	{#if tracks.length > first}
		<button class="btn" data-size="small" type="button" onclick={() => (all = !all)}>
			{all ? 'Show fewer' : `Show all ${tracks.length}`}
		</button>
	{/if}
</div>

<style>
	.shelf {
		display: grid;
		gap: 10px;
		align-content: start;
	}

	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.tracks {
		display: grid;
	}

	li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		padding: 8px 6px;
		margin: 0 -6px;
		border-top: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	li.on {
		background: var(--accent-soft);
		border-top-color: transparent;
	}

	.cover {
		position: relative;
		display: grid;
	}

	.cover :global(.play) {
		position: absolute;
		inset: 0;
	}

	.what {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.title,
	.by {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title a {
		font-weight: 650;
		color: var(--text-primary);
		text-decoration: none;
	}

	.title a:hover {
		text-decoration: underline;
	}

	.by {
		color: var(--text-secondary);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: center;
		margin-top: 3px;
		color: var(--text-tertiary);
	}

	.meta :global(.who) {
		font-size: 0.84rem;
	}

	.meta :global(.who .handle) {
		display: none;
	}

	.shelf > button {
		justify-self: start;
	}
</style>
