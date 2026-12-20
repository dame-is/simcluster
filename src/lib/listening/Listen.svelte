<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Members } from '#lib/landmarks/directory.ts';
	import Who from '#lib/landmarks/Who.svelte';
	import Art from './Art.svelte';
	import { bridged } from './bridge.svelte.ts';
	import { appleFor, coverCandidates, spotifyFor } from './links.ts';
	import OutLinks from './OutLinks.svelte';
	import { serviceName, type Play } from './plays.ts';

	/** One listen: the track, who played it and when, and where to hear it. */
	let { play, members }: { play: Play; members?: Members } = $props();

	const known = $derived(play.isrc ? bridged.get(play.isrc) : undefined);
	const by = $derived(play.artists.join(', '));
	const what = $derived(by ? `${play.track} by ${by}` : play.track);
	const where = $derived(serviceName(play.service));
	const handle = $derived(members?.get(play.did)?.handle ?? play.did);
</script>

<article class="listen">
	<Art candidates={coverCandidates(play, known)} size={44} />
	<div class="what">
		<p class="track">{play.track}</p>
		<p class="by small">
			{by || 'Unknown artist'}{#if play.album}<span class="album">{' · '}{play.album}</span>{/if}
		</p>
		<p class="meta small">
			<Who did={play.did} {handle} {members} size={18} />
			<time class="mono" datetime={new Date(play.at).toISOString()}>
				{timeAgo(play.at, clock.now)}
			</time>
			{#if where}<span class="mono where">on {where}</span>{/if}
		</p>
	</div>
	<div class="links">
		<OutLinks spotify={spotifyFor(play, known)} apple={appleFor(play, known)} {what} />
	</div>
</article>

<style>
	.listen {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 4px 12px;
		align-items: start;
		padding: 10px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.what {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.track {
		overflow: hidden;
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.by {
		overflow: hidden;
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.album {
		color: var(--text-tertiary);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: center;
		margin-top: 4px;
		color: var(--text-tertiary);
	}

	.meta :global(.who) {
		font-size: 0.86rem;
	}

	.meta :global(.who .handle) {
		display: none;
	}

	.links {
		align-self: center;
	}

	@media (max-width: 760px) {
		.listen {
			grid-template-columns: auto minmax(0, 1fr);
		}

		.links {
			grid-column: 2;
		}
	}
</style>
