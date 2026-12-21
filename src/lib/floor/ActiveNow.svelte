<script lang="ts">
	import { resolve } from '$app/paths';
	import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
	import { fold } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';

	/**
	 * How many of the cluster's accounts are active now, as one line in a
	 * menu of who is around ("98 of 568 active in the cluster"), and a way to
	 * the Map, whose live layer opens on the same count and draws what they
	 * are doing. The half hour it counts over is in its title and its label.
	 *
	 * Who is around is who has this site open. This is the cluster at large:
	 * how many of the accounts with the simcluster or simfriends label made a
	 * record on Bluesky in the last half hour (posted, liked, followed and
	 * so on), as the cluster's database counts them. One reading serves
	 * every menu on the page (src/lib/simcluster/pulse.svelte.ts), and it is
	 * read only while one of them is on the screen.
	 *
	 * Its dot has a shape for each state as well as a colour, as the Map's
	 * live button has, since the site's status colours are close to some
	 * palettes' room colours: a filled dot that beats while the count is
	 * fresh, one that breathes while it is first read, and a hollow ring when
	 * the count is stale, behind, or couldn't be read. A stale count is greyed,
	 * and a second line folds out under it to say so; for one that couldn't be
	 * read again, it says when the count is from, so an old number is not
	 * taken for now.
	 */
	let {
		onjump
	}: {
		/** After it is pressed: to put away what it was in. */
		onjump?: () => void;
	} = $props();

	const pulse = $derived(clusterPulse.value);
	const failed = $derived(clusterPulse.error !== null);
	const stale = $derived(pulse !== null && !pulse.fresh);
	const look = $derived(
		!pulse ? (failed ? 'trouble' : 'reading') : stale ? 'stale' : failed ? 'behind' : 'live'
	);
	const time = (at: number) =>
		new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
	/** Only when the count isn't now: why. */
	const note = $derived(
		!pulse ? null : stale ? 'may be behind' : failed ? `as of ${time(pulse.at)}` : null
	);
	const said = $derived(
		[
			!pulse
				? failed
					? 'Couldn’t count who is active in the cluster'
					: 'Counting who is active in the cluster'
				: `${pulse.active.toLocaleString()} of the cluster’s ${pulse.members.toLocaleString()} accounts active on Bluesky in the last ${pulse.minutes} minutes`,
			stale && 'Stale: the cluster’s database hasn’t heard from its stream for a few minutes',
			pulse && failed && !stale && `As of ${time(pulse.at)}: reading it again failed`,
			'Open the Map, live'
		]
			.filter(Boolean)
			.join('. ')
	);

	/**
	 * Watch the count while this is on the screen: while the menu, sheet or
	 * card it is in is open, and not scrolled out of sight within it.
	 */
	function watching(node: HTMLElement) {
		let stop: (() => void) | null = null;
		const seen = new IntersectionObserver((entries) => {
			if (entries.at(-1)?.isIntersecting) stop ??= clusterPulse.watch();
			else {
				stop?.();
				stop = null;
			}
		});
		seen.observe(node);
		return () => {
			seen.disconnect();
			stop?.();
		};
	}
</script>

<a
	class="active"
	href={resolve('/map')}
	data-state={look}
	aria-label={said}
	title="Accounts in the cluster that posted, liked, followed or otherwise made a record on Bluesky in the last half hour. Opens the Map’s live layer."
	onclick={onjump}
	{@attach watching}
>
	<i class="live" data-looking={look === 'reading' || undefined} aria-hidden="true"></i>
	<span class="what" aria-hidden="true">
		{#if pulse}
			<strong class="n mono"><Roll value={pulse.active} /></strong> of {pulse.members.toLocaleString()}
			active in the cluster
		{:else if failed}
			Couldn’t count who is active
		{:else}
			Counting the cluster…
		{/if}
	</span>
	<svg class="go" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d="M3 8h9.5M9 4.5 12.5 8 9 11.5" fill="none" stroke="currentColor" stroke-width="1.5" />
	</svg>
	{#if note}
		<span class="note mono" aria-hidden="true" transition:fold>{note}</span>
	{/if}
</a>

<style>
	.active {
		display: grid;
		grid-template-columns: 8px minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px 10px;
		padding: 6px 8px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	.active:hover {
		background: var(--bg-secondary);
	}

	.live {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.active[data-state='live'] .live {
		animation: beat 2.4s var(--ease-soft) infinite;
	}

	/* Stale, behind or failed: a ring, not a dot, so it doesn't read as on. */
	.active:is([data-state='stale'], [data-state='behind'], [data-state='trouble']) .live {
		color: var(--text-faint);
		background: none;
		box-shadow: inset 0 0 0 1.5px currentColor;
	}

	.active[data-state='trouble'] .live {
		color: var(--danger);
	}

	@keyframes beat {
		0%,
		100% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--status-live) 50%, transparent);
		}

		50% {
			box-shadow: 0 0 0 5px transparent;
		}
	}

	.what {
		min-width: 0;
		font-size: 0.86rem;
		line-height: 1.3;
	}

	.n {
		font-weight: 700;
	}

	/* A stale count is greyed, as on the Map. */
	.active[data-state='stale'] .n {
		color: var(--text-tertiary);
	}

	/* Under the words, when the count isn't now. */
	.note {
		grid-column: 2 / -1;
		margin-top: -8px;
		font-size: calc(0.74rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.go {
		color: var(--text-tertiary);
	}

	.active:hover .go {
		color: var(--text-secondary);
	}
</style>
