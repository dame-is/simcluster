<script lang="ts">
	import { resolve } from '$app/paths';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { roomFacts } from '#lib/data/facts.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { ROOMS, roomById, type Room } from '#lib/rooms.ts';
	import { SITE_LINE } from '#lib/site.ts';
	import Disc from '#lib/ui/Disc.svelte';

	/**
	 * The panel beside the floor: the whole floor when nothing is picked, a
	 * room's details when one is, a person's when they are.
	 */
	let {
		room,
		person,
		onroom,
		onperson,
		onenter,
		onclose
	}: {
		room: Room | null;
		person: Person | null;
		onroom: (room: Room) => void;
		onperson: (person: Person) => void;
		onenter: (room: Room) => void;
		onclose: () => void;
	} = $props();

	const people = $derived(presence.people);
	const inside = $derived(room ? people.filter((p) => p.place === room.id) : []);
	const facts = $derived(room ? roomFacts(room.id, store.db, store.me, clock.now) : []);
	const where = $derived(person ? (roomById(person.place) ?? null) : null);
	const headcount = $derived(
		Object.fromEntries(ROOMS.map((r) => [r.id, people.filter((p) => p.place === r.id).length]))
	);
</script>

{#snippet row(p: Person)}
	<li>
		<button class="row" type="button" onclick={() => onperson(p)}>
			<Disc person={p} size={26} />
			<span class="row-name">{nameOf(p)}</span>
			{#if p.you}<span class="pill">you</span>{/if}
			{#if p.sample}<span class="pill">sample</span>{/if}
		</button>
	</li>
{/snippet}

{#if room}
	<div class="head" style:--room={room.color}>
		<i class="swatch" aria-hidden="true"></i>
		<h2 class="display">{room.name}</h2>
		<button class="btn close" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
			Close
		</button>
	</div>
	<p>{room.blurb}</p>
	<a
		class="btn"
		data-kind="primary"
		href={resolve(room.path)}
		onclick={(event) => {
			event.preventDefault();
			onenter(room);
		}}
	>
		Go into {room.name}
	</a>

	<section>
		<h3>Here now</h3>
		{#if inside.length}
			<ul class="rows">
				{#each inside as p (p.key)}
					{@render row(p)}
				{/each}
			</ul>
		{:else}
			<p class="muted small">Nobody is in here right now.</p>
		{/if}
	</section>

	<section>
		<h3>Lately</h3>
		<ul class="facts">
			{#each facts as fact (fact)}
				<li>{fact}</li>
			{/each}
		</ul>
	</section>
{:else if person}
	<div class="head">
		<Disc {person} size={36} />
		<h2 class="display">{nameOf(person)}</h2>
		<button class="btn close" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
			Close
		</button>
	</div>
	{#if person.you}
		<p>
			This is you{person.name ? '' : ', without a name yet'}. Other people see your disc wherever
			you are.
		</p>
		{#if store.mode === 'practice' && account.status !== 'in'}
			<button class="btn" type="button" popovertarget="site-who">
				{person.name ? 'Change your name' : 'Pick a name'}
			</button>
		{/if}
	{:else if person.sample}
		<p>
			A sample member: invented, to show how the floor looks with people on it. Turn the samples off
			under “Practice rooms” in the header.
		</p>
	{/if}
	<section>
		<h3>Where</h3>
		{#if where}
			<button class="row" type="button" style:--room={where.color} onclick={() => onroom(where)}>
				<i class="swatch" aria-hidden="true"></i>
				<span class="row-name">In {where.name}</span>
			</button>
		{:else}
			<p class="muted small">On the floor, between rooms.</p>
		{/if}
	</section>
{:else}
	<div class="head">
		<h2 class="display">The floor</h2>
	</div>
	<p>{SITE_LINE} <a href={resolve('/about')}>What is the simcluster?</a></p>
	<p class="muted small">
		Drag to move around, scroll or pinch to zoom. Pick a room to see who is in it, or a person to
		see where they are.
	</p>

	<section>
		<h3>Rooms</h3>
		<ul class="rows">
			{#each ROOMS as r (r.id)}
				<li>
					<button class="row" type="button" style:--room={r.color} onclick={() => onroom(r)}>
						<i class="swatch" aria-hidden="true"></i>
						<span class="row-name">{r.name}</span>
						<span class="row-n mono">{headcount[r.id] || ''}</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>

	<section>
		<h3>Around now</h3>
		<p class="small muted">{count(people.length, 'person', 'people')} across the site.</p>
		<ul class="rows">
			{#each people as p (p.key)}
				{@render row(p)}
			{/each}
		</ul>
	</section>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	h2 {
		flex: 1;
		min-width: 0;
		font-size: 1.4rem;
		overflow-wrap: anywhere;
	}

	.close {
		display: none;
	}

	h3 {
		margin-bottom: 6px;
	}

	section {
		padding-top: 14px;
		border-top: 1px solid var(--border-subtle);
	}

	.swatch {
		flex: none;
		width: 14px;
		height: 14px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.rows {
		display: grid;
		gap: 2px;
		margin: 0 -8px;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 40px;
		padding: 4px 8px;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.row:hover {
		background: var(--bg-tertiary);
	}

	.row-name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row-n {
		color: var(--text-tertiary);
	}

	.facts {
		display: grid;
		gap: 4px;
		font-size: 0.94rem;
		color: var(--text-secondary);
	}

	@media (max-width: 760px) {
		.close {
			display: inline-flex;
		}
	}
</style>
