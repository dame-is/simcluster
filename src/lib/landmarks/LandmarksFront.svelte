<script lang="ts">
	import { resolve } from '$app/paths';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { profiles, shown, wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { subColor, subOn, subroomsOf, type SubroomIn } from '#lib/rooms.ts';
	import { sites } from './bisk.ts';
	import { fmt, profileLink } from './format.ts';
	import { loadBisk, loadMuseum, loadTopChicken } from './live.ts';
	import { allPieces, oeuvres } from './museum.ts';
	import { chickens } from './topChicken.ts';

	/**
	 * The Landmarks' front: a door to each room inside, with a line or two of
	 * what is going on in it, read live, and whose project it is.
	 */

	type Status = { lines: string[]; failed?: boolean };
	type Landmark = SubroomIn<'landmarks'>['id'];
	let status = $state<Record<Landmark, Status>>({
		'top-chicken': { lines: [] },
		museum: { lines: [] },
		bisk: { lines: [] }
	});
	let reigning = $state<{ did: string; handle: string; likes: number } | null>(null);

	loadTopChicken().then(
		(file) => {
			const last = file.crowns.at(-1);
			if (last) {
				reigning = { did: last.did, handle: last.handle, likes: last.likes };
				wantProfiles([last.did]);
			}
			status['top-chicken'] = {
				lines: [
					`${count(file.crowns.length, 'crown')}, ${count(chickens(file.crowns).length, 'chicken')}`
				]
			};
		},
		() => (status['top-chicken'] = { lines: [], failed: true })
	);

	loadMuseum().then(
		(file) => {
			const pieces = allPieces(file);
			const last = pieces.at(-1);
			status.museum = {
				lines: [
					`${count(pieces.length, 'piece')} by ${count(oeuvres(file, pieces).length, 'artist')}`,
					...(last ? [`Last hung ${timeAgo(last.t * 1000, clock.now)}`] : [])
				]
			};
		},
		() => (status.museum = { lines: [], failed: true })
	);

	loadBisk().then(
		(file) => {
			const shelf = sites(file.builds);
			const newest = shelf[0];
			status.bisk = {
				lines: [
					`${count(shelf.length, 'site')} built`,
					...(newest ? [`Latest: ${newest.name}, ${timeAgo(newest.last.t * 1000, clock.now)}`] : [])
				]
			};
		},
		() => (status.bisk = { lines: [], failed: true })
	);

	const reigningName = $derived(
		reigning ? shown(profiles.get(reigning.did))?.displayName?.trim() || `@${reigning.handle}` : ''
	);

	const BY: Record<Landmark, { who: string; did: string }[]> = {
		'top-chicken': [
			{ who: 'dave', did: 'dave.9000ish.uk' },
			{ who: 'Grace', did: 'gracekind.net' },
			{ who: 'thebadcode', did: 'thebadcode.com' }
		],
		museum: [{ who: 'Norvid', did: 'norvid-studies.bsky.social' }],
		bisk: [{ who: 'rob', did: 'bisks.net' }]
	};
	const ROLE: Record<Landmark, string> = {
		'top-chicken': 'The ranking and the bot by dave, after Grace; the labeler by thebadcode',
		museum: 'Collected by Norvid',
		bisk: 'Made and run by rob'
	};
</script>

<p class="lede">
	Some things in the cluster are bigger than any one post: a daily crown, a museum kept in a thread,
	a bot that builds what it is asked for. Each one is somebody’s project, and each has a room here.
</p>

<ul class="doors">
	{#each subroomsOf('landmarks') as sub (sub.id)}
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
					{#if sub.id === 'top-chicken' && reigning}
						<p class="now">
							<span class="mono tag">Now</span>
							{reigningName}, {fmt(reigning.likes)} likes
						</p>
					{/if}
					{#if status[sub.id].failed}
						<p class="small muted">Its data didn’t load just now.</p>
					{:else if status[sub.id].lines.length}
						<ul class="facts small">
							{#each status[sub.id].lines as line (line)}<li>{line}</li>{/each}
						</ul>
					{:else}
						<p class="small muted" aria-busy="true">Reading…</p>
					{/if}
					<p class="by small muted">
						{ROLE[sub.id]}:
						{#each BY[sub.id] as person, i (person.did)}{i ? ', ' : ''}<a
								href={profileLink(person.did)}
								rel="noopener noreferrer"
							>
								@{person.did}
							</a>{/each}
					</p>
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

	.now {
		font-weight: 650;
	}

	.tag {
		margin-right: 6px;
		color: var(--text-tertiary);
	}

	.facts {
		display: grid;
		gap: 2px;
		color: var(--text-secondary);
	}

	.by {
		margin-top: auto;
		padding-top: 10px;
		border-top: 1px solid var(--border-subtle);
	}
</style>
