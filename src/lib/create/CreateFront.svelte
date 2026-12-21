<script lang="ts">
	import { resolve } from '$app/paths';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { dayOf } from '#lib/data/prompts.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { dayName } from '#lib/poetry/daily.ts';
	import PoemFrame from '#lib/poetry/PoemFrame.svelte';
	import { subColor, subOn, subroomsOf, type SubroomId } from '#lib/rooms.ts';

	/**
	 * Create's front: a door to each room inside, with what has been made
	 * there lately, read from the rooms as they are. Post Poetry's door
	 * shows its newest poem.
	 */

	const db = $derived(store.db);
	const today = $derived(dayName(dayOf(clock.now)));
	const newest = $derived(
		db.poems.reduce<(typeof db.poems)[number] | null>((a, b) => (!a || b.at > a.at ? b : a), null)
	);

	const lines = $derived.by((): Partial<Record<SubroomId, string[]>> => {
		const strokes = db.drawings.reduce((sum, d) => sum + d.strokes.length, 0);
		const moved = db.notes.reduce(
			(most, n) => Math.max(most, n.moved),
			db.drawings.at(-1)?.at ?? 0
		);
		const todays = db.poems.filter((p) => p.day === today).length;
		return {
			whiteboard: [
				`${count(db.notes.length, 'note')}, ${count(strokes, 'stroke')}`,
				...(moved ? [`Last touched ${timeAgo(moved, clock.now)}`] : [])
			],
			poetry: [
				`${count(db.poems.length, 'poem')} on the wall`,
				todays ? `${count(todays, 'poem')} from today’s post` : 'Nothing from today’s post yet'
			]
		};
	});
</script>

<p class="lede">
	Places to make something with everyone else: a whiteboard to draw on, and a wall of poems cut from
	posts.
</p>

<ul class="doors">
	{#each subroomsOf('create') as sub (sub.id)}
		<li>
			<article class="door" style:--sub={subColor(sub)} style:--on-sub={subOn(sub)}>
				<a class="lintel" href={resolve(sub.path)}>
					<span class="display name">{sub.name}</span>
					<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" />
					</svg>
				</a>
				<div class="inside">
					<p>{sub.blurb}</p>
					{#if store.settled}
						<ul class="facts small">
							{#each lines[sub.id] ?? [] as line (line)}<li>{line}</li>{/each}
						</ul>
					{:else}
						<p class="small muted" aria-busy="true">Reading…</p>
					{/if}
					{#if sub.id === 'poetry' && newest}
						<figure class="newest" style:--room={subColor(sub)}>
							<PoemFrame tiles={newest.tiles} board={newest.board} label={newest.text} />
							<figcaption class="small muted">
								Newest: {newest.name ? `“${newest.name}”, by` : 'by'}
								{newest.by.name}
							</figcaption>
						</figure>
					{/if}
				</div>
			</article>
		</li>
	{/each}
</ul>

<style>
	.lede {
		max-width: 64ch;
		font-size: 1.08rem;
	}

	.doors {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 8), 1fr));
		gap: var(--cell) calc(var(--cell) / 2);
		margin-top: var(--cell);
	}

	.door {
		display: grid;
		grid-template-rows: auto 1fr;
		height: 100%;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.lintel {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: calc(var(--cell) * 2);
		padding: 0 18px;
		color: var(--on-sub);
		text-decoration: none;
		background: var(--sub);
	}

	.lintel:hover .name {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.name {
		font-size: 1.5rem;
	}

	.inside {
		display: grid;
		align-content: start;
		gap: 12px;
		padding: 16px 18px 18px;
	}

	.facts {
		display: grid;
		gap: 2px;
		color: var(--text-secondary);
	}

	.newest {
		display: grid;
		gap: 6px;
		max-width: calc(var(--cell) * 9);
		margin: 0;
	}
</style>
