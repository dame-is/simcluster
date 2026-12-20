<script lang="ts">
	import { resolve } from '$app/paths';
	import { access, locked, openToAll } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { roomFacts } from '#lib/data/facts.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { ROOMS, roomById, type Room } from '#lib/rooms.ts';
	import { SITE_LINE } from '#lib/site.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import SignIn from '#lib/ui/SignIn.svelte';

	/**
	 * The panel beside the floor: the whole floor when nothing is picked, a
	 * room's details when one is, a person's when they are. To someone who is
	 * not in the group yet, it is where to sign in, or how to join.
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

	const now = $derived(access());
	const groupName = $derived(group.face?.displayName ?? 'simcluster');
	const people = $derived(presence.people);
	const inside = $derived(room ? people.filter((p) => p.place === room.id) : []);
	const shut = $derived(room ? locked(room) : false);
	const facts = $derived(room && !shut ? roomFacts(room.id, store.db, store.me, clock.now) : []);
	const where = $derived(person ? (roomById(person.place) ?? null) : null);
	// "Map and Directory", for telling visitors which rooms they can go into.
	const openNames = new Intl.ListFormat('en', { type: 'conjunction' }).format(
		ROOMS.filter(openToAll).map((r) => r.name)
	);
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
		</button>
	</li>
{/snippet}

{#snippet rooms()}
	<section>
		<h3>Rooms</h3>
		<ul class="rows">
			{#each ROOMS as r (r.id)}
				<li>
					<button class="row" type="button" style:--room={r.color} onclick={() => onroom(r)}>
						<i class="swatch" aria-hidden="true"></i>
						<span class="row-name">{r.name}</span>
						{#if locked(r)}
							<span class="row-n" title="Members only"><Lock size={12} /></span>
						{:else}
							<span class="row-n mono">{headcount[r.id] || ''}</span>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	</section>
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
	{#if shut}
		<p class="shut small" style:--room={room.color}>
			<Lock size={12} />
			{now.kind === 'out'
				? 'For members of the group. Sign in to go in.'
				: 'For members of the group.'}
		</p>
	{/if}
	<a
		class="btn"
		data-kind={shut ? undefined : 'primary'}
		href={resolve(room.path)}
		onclick={(event) => {
			event.preventDefault();
			onenter(room);
		}}
	>
		{shut ? `Go to ${room.name}` : `Go into ${room.name}`}
	</a>

	{#if !shut}
		{#if now.kind === 'member'}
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
		{:else}
			<p class="muted small">Open to everyone. Who is around shows only to members.</p>
		{/if}

		<section>
			<h3>Lately</h3>
			<ul class="facts">
				{#each facts as fact (fact)}
					<li>{fact}</li>
				{/each}
			</ul>
		</section>
	{/if}
{:else if person}
	<div class="head">
		<Disc {person} size={36} />
		<h2 class="display">{nameOf(person)}</h2>
		<button class="btn close" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
			Close
		</button>
	</div>
	{#if person.you}
		<p>This is you. Other members see your disc wherever you are.</p>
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
{:else if now.kind === 'out'}
	<SignIn line="Sign in with your Bluesky or Atmosphere handle to come into the simcluster." />
	<p class="small muted">
		{openNames
			? `${openNames} ${openNames.includes(' and ') ? 'are' : 'is'} open to anyone. The other rooms are for members of ${groupName}.`
			: `Every room here is for members of ${groupName}.`}
		<a href={resolve('/about')}>What is the simcluster?</a>
	</p>
	{@render rooms()}
{:else if now.kind !== 'member'}
	<div class="head">
		<h2 class="display">The floor</h2>
	</div>
	{#if now.kind === 'checking'}
		<p class="muted" aria-live="polite">{now.text}</p>
	{:else if now.kind === 'unknown'}
		<p>{now.error}</p>
		<div class="actions">
			<button
				class="btn"
				data-kind="primary"
				type="button"
				disabled={group.busy}
				onclick={() => group.loadStanding()}
			>
				Try again
			</button>
		</div>
	{:else}
		<p>
			You’re signed in as {account.handle ? `@${account.handle}` : account.name}, but you’re not a
			member of {groupName} yet, so the members’ rooms are shut to you.
		</p>
		<div class="actions">
			<a class="btn" data-kind="primary" href={resolve('/group')}>
				{group.invites.length ? 'See your invitation' : 'How to join'}
			</a>
			<button
				class="btn"
				data-kind="quiet"
				type="button"
				disabled={account.busy}
				onclick={() => account.signOut()}
			>
				Not you? Sign out
			</button>
		</div>
	{/if}
	{@render rooms()}
{:else}
	<div class="head">
		<h2 class="display">The floor</h2>
	</div>
	<p>{SITE_LINE} <a href={resolve('/about')}>What is the simcluster?</a></p>
	<p class="muted small">
		Drag to move around, scroll or pinch to zoom. Pick a room to see who is in it, or a person to
		see where they are.
	</p>

	{@render rooms()}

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

	.shut {
		display: flex;
		align-items: center;
		gap: 6px;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.row-n {
		display: inline-flex;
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
