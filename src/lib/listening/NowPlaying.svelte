<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Members } from '#lib/landmarks/directory.ts';
	import Who from '#lib/landmarks/Who.svelte';
	import { moved, pop } from '#lib/ui/motion.ts';
	import Art from './Art.svelte';
	import { bridged, wantBridges } from './bridge.svelte.ts';
	import { appleFor, coverCandidates, spotifyFor } from './links.ts';
	import OutLinks from './OutLinks.svelte';
	import { serviceName, type NowPlaying } from './plays.ts';

	/**
	 * Who is listening right now, from the "now playing" record teal.fm or
	 * Rocksky keeps for them. A scrobbler that doesn't write one (several
	 * don't) shows its plays below as they finish, and not here.
	 */
	let { now, members }: { now: readonly NowPlaying[]; members?: Members } = $props();

	$effect(() => wantBridges(now.filter((n) => !n.spotify || !n.apple).map((n) => n.isrc)));
</script>

<ul class="now">
	{#each now as n (n.did)}
		{const known = $derived(n.isrc ? bridged.get(n.isrc) : undefined)}
		{const by = $derived(n.artists.join(', '))}
		{const where = $derived(serviceName(n.service))}
		<li class="card" animate:moved in:pop out:pop>
			<div class="cover">
				<Art candidates={coverCandidates(n, known)} size={64} />
				<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
			</div>
			<div class="what">
				<p class="track">{n.track}</p>
				<p class="by small">{by || 'Unknown artist'}</p>
				<Who did={n.did} handle={members?.get(n.did)?.handle ?? n.did} {members} size={20} />
				<p class="when muted mono">
					Started {timeAgo(n.since, clock.now)}{where ? ` · on ${where}` : ''}
				</p>
				<OutLinks
					spotify={spotifyFor(n, known)}
					apple={appleFor(n, known)}
					what={by ? `${n.track} by ${by}` : n.track}
				/>
			</div>
		</li>
	{/each}
</ul>

<style>
	.now {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 7), 1fr));
		gap: var(--u);
	}

	.card {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		padding: 12px;
		border-top: 3px solid var(--room);
	}

	.cover {
		position: relative;
		align-self: start;
	}

	.what {
		display: grid;
		gap: 3px;
		align-content: start;
		min-width: 0;
	}

	.when {
		margin-bottom: 6px;
		font-size: calc(0.76rem * var(--mono-scale));
	}

	.what :global(.who) {
		margin-top: 4px;
		font-size: 0.88rem;
	}

	.what :global(.who .handle) {
		display: none;
	}

	.what :global(.out) {
		margin-top: 6px;
	}

	.track {
		overflow: hidden;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.by {
		overflow: hidden;
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Three bars that move while it plays: the room is live. */
	.eq {
		position: absolute;
		right: 4px;
		bottom: 4px;
		display: flex;
		gap: 2px;
		align-items: end;
		height: 14px;
		padding: 2px 3px;
		background: color-mix(in srgb, var(--bg-elevated) 82%, transparent);
		border-radius: 2px;
	}

	.eq i {
		width: 3px;
		height: 100%;
		background: var(--room);
		transform-origin: bottom;
		animation: eq 1.1s var(--ease-soft) infinite alternate;
	}

	.eq i:nth-child(2) {
		animation-delay: -0.4s;
		animation-duration: 0.9s;
	}

	.eq i:nth-child(3) {
		animation-delay: -0.7s;
		animation-duration: 1.3s;
	}

	@keyframes eq {
		from {
			transform: scaleY(0.25);
		}
		to {
			transform: scaleY(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.eq i {
			animation: none;
			transform: scaleY(0.6);
		}
	}
</style>
