<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import Who from '#lib/landmarks/Who.svelte';
	import { dayName, filmLink, FIRST_ROWS, stars } from './films.ts';
	import { films } from './films.svelte.ts';
	import { titles } from './titles.svelte.ts';

	/**
	 * The shelf of films: what people in the cluster have watched, from their
	 * diaries on Cinebluster, with their stars and whether they like it. A
	 * review is linked to and not shown. It is read when it comes near the
	 * screen (films.svelte.ts), and the titles come after (titles.svelte.ts).
	 */

	/** How many more rows a press on Show more brings. */
	const STEP = 16;
	/** How many of a film's people are named. */
	const NAMED = 3;

	let wanted = $state(FIRST_ROWS);

	const rows = $derived(films.rows.slice(0, wanted));
	const waiting = $derived(films.reading === 'idle' || films.reading === 'reading');

	// Rows move while the diaries are read, so Wikidata is asked only about the shelf as it ends up.
	$effect(() => {
		if (films.reading === 'done') void titles.want(rows.map((row) => row.film));
	});

	/** Read the films once the shelf is within a screen or so of being seen. */
	function near(node: HTMLElement) {
		const watch = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				watch.disconnect();
				void titles.load();
				void films.open();
			},
			{ rootMargin: '600px' }
		);
		watch.observe(node);
		return () => watch.disconnect();
	}
</script>

<section class="films card panel" aria-labelledby="films-title" {@attach near}>
	<h3 id="films-title">Films people here have watched</h3>
	{#if films.reading === 'failed'}
		<p class="small muted">The films couldn’t be read just now.</p>
		<button class="btn" data-size="small" type="button" onclick={() => films.open()}>
			Try again
		</button>
	{:else if waiting && !rows.length}
		<div class="bones" aria-hidden="true">
			{#each [55, 40, 65] as w (w)}
				<span>
					<i class="bone" style:--bone-w="{w}%"></i>
					<i class="bone small" style:--bone-w="35%"></i>
				</span>
			{/each}
		</div>
	{:else if !rows.length}
		<p class="small muted">There are no films to show here yet.</p>
	{:else}
		<p class="small muted">
			{count(films.rows.length, 'film')} from the
			<a href="https://cinebluster.com" target="_blank" rel="noopener noreferrer">Cinebluster</a>
			diaries of {count(films.people, 'person', 'people')}.
			{#if films.missed}Some of {count(films.missed, 'person’s', 'people’s')} films couldn’t be read.{/if}
		</p>
		<ol>
			{#each rows as row (row.film)}
				{const title = $derived(titles.of(row.film))}
				<li>
					<p class="title">
						<a href={filmLink(row.film)} target="_blank" rel="noopener noreferrer">
							{#if title}{title}{:else if title === null}A film on Cinebluster{:else}<i
									class="bone"
									style:--bone-w="9em"
									aria-hidden="true"
								></i><span class="sr-only">A film on Cinebluster</span>{/if}
						</a>
					</p>
					<ul>
						{#each row.watchers.slice(0, NAMED) as one (one.did)}
							<li class="small">
								<Who
									did={one.did}
									handle={films.members?.get(one.did)?.handle ?? one.did}
									members={films.members ?? undefined}
									size={16}
								/>
								{#if one.rating}
									<span class="stars" role="img" aria-label="{one.rating / 2} out of 5 stars">
										{stars(one.rating)}
									</span>
								{/if}
								{#if one.liked}<span role="img" aria-label="Likes it" title="Likes it">♥</span>{/if}
								{#if one.rewatch}<span>Rewatch</span>{/if}
								{#if one.reviewed}
									<a href={filmLink(row.film)} target="_blank" rel="noopener noreferrer">
										Review<span class="sr-only"> on Cinebluster</span>
									</a>
								{/if}
								{#if one.day}<span class="mono">{dayName(one.day, clock.now)}</span>{/if}
							</li>
						{/each}
					</ul>
					{#if row.watchers.length > NAMED}
						<p class="small muted">and {row.watchers.length - NAMED} more</p>
					{/if}
				</li>
			{/each}
		</ol>
		{#if films.rows.length > wanted}
			<button class="btn" data-size="small" type="button" onclick={() => (wanted += STEP)}>
				Show more ({(films.rows.length - wanted).toLocaleString()} left)
			</button>
		{/if}
	{/if}
</section>

<style>
	.films {
		display: grid;
		gap: 14px;
		align-content: start;
		margin-top: var(--cell);
	}

	ol,
	ul,
	.bones,
	.bones span {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.bones {
		gap: 16px;
	}

	ol > li {
		display: grid;
		gap: 4px;
		min-width: 0;
		padding: 10px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.title {
		overflow-wrap: anywhere;
	}

	.title a {
		font-weight: 650;
		color: var(--text-primary);
		text-decoration: none;
	}

	.title a:hover {
		text-decoration: underline;
	}

	ul > li {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: center;
		min-width: 0;
		color: var(--text-tertiary);
	}

	ul :global(.who) {
		font-size: 0.84rem;
	}

	ul :global(.who .handle) {
		display: none;
	}

	.stars {
		color: var(--text-secondary);
	}

	.films > button {
		justify-self: start;
	}
</style>
