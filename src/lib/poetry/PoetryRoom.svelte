<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { dayOf } from '#lib/data/prompts.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { people } from '#lib/talk/people.svelte.ts';
	import { poemAnchor } from '#lib/talk/spots.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { toAnisota } from './anisota.svelte.ts';
	import { dayName } from './daily.ts';
	import PoemCard from './PoemCard.svelte';
	import { hearShares } from './share.ts';
	import type { WordsFrom } from './sources.ts';
	import Studio from './Studio.svelte';

	/**
	 * Post Poetry: the studio, and the wall of poems hung from it, newest
	 * first. `?words=` picks where the studio's words come from (nothing for
	 * today's post, `me` for the member's own posts, a handle for another
	 * member's); `?poem=` shows one poem on its own.
	 */

	hearShares();
	$effect(() => toAnisota.resume(store.db.poems));

	const PATH = '/create/poetry';
	const words = $derived(page.url.searchParams.get('words')?.trim().toLowerCase() || null);
	const openId = $derived(page.url.searchParams.get('poem'));
	const source = $derived<WordsFrom>(
		words === 'me' ? { kind: 'mine' } : words ? { kind: 'member', handle: words } : { kind: 'day' }
	);
	const sourceKey = $derived(source.kind === 'member' ? `h:${source.handle}` : source.kind);
	const day = $derived(dayOf(clock.now));
	const today = $derived(dayName(day));

	/** Everyone else in the group whose posts can be cut up, by name. */
	const members = $derived(
		people.all
			.filter((p) => p.did !== store.me?.id)
			.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
	);

	function pick(next: 'day' | 'mine' | 'member') {
		if (next === 'member') {
			const first = source.kind === 'member' ? source.handle : members[0]?.handle;
			if (first) void goto(`${resolve(PATH)}?words=${encodeURIComponent(first)}`, { reset: false });
			return;
		}
		void goto(next === 'mine' ? `${resolve(PATH)}?words=me` : resolve(PATH), { reset: false });
	}

	/* ── The wall ── */

	type Only = 'all' | 'today' | 'mine';
	let only = $state<Only>('all');

	const poems = $derived([...store.db.poems].sort((a, b) => b.at - a.at));
	const todays = $derived(poems.filter((p) => p.day === today));
	const shown = $derived(
		only === 'today'
			? todays
			: only === 'mine'
				? poems.filter((p) => p.by.id === store.me?.id)
				: poems
	);
	const open = $derived(openId ? (poems.find((p) => p.id === openId) ?? null) : null);

	let target = $state<string | null>(null);

	async function hung(id: string) {
		if (only === 'mine' || (only === 'today' && source.kind !== 'day')) only = 'all';
		target = id;
		await tick();
		document
			.getElementById(poemAnchor(id))
			?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	}
</script>

{#if openId}
	<div class="alone">
		{#if open}
			<PoemCard poem={open} big target />
			<p class="small muted">
				<a href={resolve(PATH)}>Make one of your own</a> from today’s post.
			</p>
		{:else if store.settled}
			<p>This poem isn’t on the wall any more. Its poet may have taken it down.</p>
			<p><a href={resolve(PATH)}>Back to Post Poetry</a></p>
		{:else}
			<p class="muted" aria-busy="true">Finding the poem…</p>
		{/if}
	</div>
{:else}
	<section class="make" aria-labelledby="poetry-make">
		<h2 id="poetry-make" class="sr-only">Make a poem</h2>
		<div class="pick">
			<div class="switch" role="group" aria-label="Words from" {@attach thumb}>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={source.kind === 'day'}
					onclick={() => pick('day')}
				>
					Today’s post
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={source.kind === 'mine'}
					onclick={() => pick('mine')}
				>
					Your posts
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={source.kind === 'member'}
					disabled={!members.length}
					onclick={() => pick('member')}
				>
					A member’s
				</button>
			</div>
			{#if source.kind === 'member'}
				<label class="sr-only" for="poetry-member">Whose posts</label>
				<select
					id="poetry-member"
					class="field"
					value={source.handle}
					onchange={(e) =>
						void goto(`${resolve(PATH)}?words=${encodeURIComponent(e.currentTarget.value)}`, {
							reset: false
						})}
				>
					{#if !members.some((m) => m.handle === source.handle)}
						<option value={source.handle}>@{source.handle}</option>
					{/if}
					{#each members as member (member.did)}
						<option value={member.handle}>{member.name} (@{member.handle})</option>
					{/each}
				</select>
			{/if}
		</div>

		{#key sourceKey}
			<Studio {source} {day} onhung={hung} />
		{/key}
	</section>

	<section class="wall" aria-labelledby="poetry-wall">
		<div class="wall-head">
			<h2 id="poetry-wall" class="display">
				On the wall{#if poems.length}: <Roll value={poems.length} />{/if}
			</h2>
			{#if poems.length}
				<div class="switch" role="group" aria-label="Show" {@attach thumb}>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={only === 'all'}
						onclick={() => (only = 'all')}
					>
						All
					</button>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={only === 'today'}
						onclick={() => (only = 'today')}
					>
						From today’s post ({todays.length})
					</button>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={only === 'mine'}
						onclick={() => (only = 'mine')}
					>
						Yours
					</button>
				</div>
			{/if}
		</div>

		{#if shown.length}
			<ul class="poems">
				{#each shown as poem (poem.id)}
					<li><PoemCard {poem} target={target === poem.id} /></li>
				{/each}
			</ul>
		{:else if !poems.length}
			<p class="muted">Nothing on the wall yet. The first poem from today’s post could be yours.</p>
		{:else if only === 'today'}
			<p class="muted">No poems from today’s post yet.</p>
		{:else}
			<p class="muted">You haven’t hung a poem yet.</p>
		{/if}
	</section>
{/if}

<style>
	.make {
		display: grid;
		gap: 12px;
	}

	.pick {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	.pick select {
		width: auto;
		max-width: 100%;
	}

	.wall {
		display: grid;
		gap: 12px;
		padding-top: var(--cell);
		margin-top: var(--cell);
		border-top: var(--edge) solid var(--border-subtle);
	}

	.wall-head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
		justify-content: space-between;
	}

	.wall-head h2 {
		font-size: 1.4rem;
	}

	.poems {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(var(--cell) * 7)), 1fr));
		gap: 12px;
		align-items: start;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.alone {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
	}
</style>
