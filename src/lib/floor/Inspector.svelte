<script lang="ts">
	import { resolve } from '$app/paths';
	import { access, locked, openToAll } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { roomFacts } from '#lib/data/facts.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { ROOMS, roomById, subColor, subroomsOf, type Room } from '#lib/rooms.ts';
	import { SITE_LINE, SITE_NAME } from '#lib/site.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	/**
	 * The panel beside the floor: the whole floor when nothing is picked, a
	 * room's details when one is, a person's when they are. To someone who is
	 * not in the group yet, it is where to sign in, or how to join.
	 *
	 * It does not list the rooms: the floor is that list, and the site's bar
	 * has it in words. On a phone the panel is a sheet over the floor's foot,
	 * so it says less there, and signing in is a button that opens the box
	 * rather than the box itself.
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
	// Who is around shows only to members, so an open room tells a visitor that it is open instead.
	const status = $derived(
		!room
			? ''
			: shut
				? 'Members only'
				: now.kind !== 'member'
					? 'Open to all'
					: inside.length
						? `${inside.length} ${room.doing}`
						: 'Nobody here right now'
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

{#snippet close()}
	<button class="btn close" data-kind="quiet" data-size="small" type="button" onclick={onclose}>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
		<span class="sr-only">Close</span>
	</button>
{/snippet}

{#if room}
	<div class="head" style:--room={room.color}>
		<i class="swatch" aria-hidden="true"></i>
		<h2 class="display">{room.name}</h2>
		{@render close()}
	</div>
	<p class="status mono" style:--room={room.color}>
		{#if shut}<Lock size={12} />{/if}
		{#if !shut && now.kind === 'member' && inside.length}
			<span><Roll value={inside.length} /> {room.doing}</span>
		{:else}
			{status}
		{/if}
	</p>
	<p>{room.blurb}</p>
	<div class="actions">
		{#if shut && now.kind === 'out'}
			<button class="btn go" data-kind="primary" type="button" popovertarget="site-who">
				Sign in to go in
			</button>
		{:else if shut && now.kind === 'outsider'}
			<a class="btn go" data-kind="primary" href={resolve('/group')}>
				{group.invites.length ? 'See your invitation' : 'How to join'}
			</a>
		{:else}
			<a
				class="btn go"
				data-kind={shut ? undefined : 'primary'}
				href={resolve(room.path)}
				onclick={(event) => {
					event.preventDefault();
					onenter(room);
				}}
			>
				{shut ? `Go to ${room.name}` : `Go into ${room.name}`}
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path
						d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
					/>
				</svg>
			</a>
		{/if}
	</div>

	{#if subroomsOf(room.id).length}
		<section>
			<h3>Inside</h3>
			<ul class="rows">
				{#each subroomsOf(room.id) as sub (sub.id)}
					<li>
						<a class="row sub" href={resolve(sub.path)} style:--room={subColor(sub)}>
							<i class="swatch" aria-hidden="true"></i>
							<span class="sub-text">
								<span class="row-name">{sub.name}</span>
								<span class="sub-blurb small">{sub.blurb}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if !shut}
		{#if now.kind !== 'member'}
			<p class="muted small">Who is around shows only to members.</p>
		{:else if inside.length}
			<section>
				<h3>Here now</h3>
				<ul class="rows">
					{#each inside as p (p.key)}
						{@render row(p)}
					{/each}
				</ul>
			</section>
		{/if}

		<section class="lately">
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
		{@render close()}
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
	{#if display.phone}
		<!-- The dock under this has the button that signs in. -->
		<div class="head">
			<h2 class="display">{SITE_NAME}</h2>
		</div>
		<p>{SITE_LINE}</p>
	{:else}
		<SignIn line="Sign in with your Bluesky or Atmosphere handle to come into the simcluster." />
	{/if}
	<p class="small muted">
		{openNames
			? `${openNames} ${openNames.includes(' and ') ? 'are' : 'is'} open to anyone. The other rooms are for members of ${groupName}.`
			: `Every room here is for members of ${groupName}.`}
		<a href={resolve('/about')}>What is the simcluster?</a>
	</p>
{:else}
	<div class="head">
		<h2 class="display">The floor</h2>
	</div>
	<!-- Until it is known who this is, bones stand where the floor's own panel will be. -->
	<Skeleton ready={now.kind !== 'checking'} label={now.kind === 'checking' ? now.text : ''}>
		{#snippet bones()}
			<div class="stack">
				<p>
					<i class="bone"></i>
					<i class="bone" style:--bone-w="64%"></i>
				</p>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="82%"></i>
				</p>
				<section>
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h3><i class="bone" style:--bone-w="6.5em"></i></h3>
					<ul class="rows">
						{#each [7, 5, 8.5] as w, i (i)}
							<li class="row">
								<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
								<span class="row-name"><i class="bone" style:--bone-w="{w}em"></i></span>
							</li>
						{/each}
					</ul>
				</section>
			</div>
		{/snippet}

		<div class="stack">
			{#if now.kind === 'unknown'}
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
			{:else if now.kind === 'outsider'}
				<p>
					You’re signed in as {account.handle ? `@${account.handle}` : account.name}, but you’re not
					a member of {groupName} yet, so the members’ rooms are shut to you.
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
			{:else if now.kind === 'member'}
				<p>{SITE_LINE} <a href={resolve('/about')}>What is the simcluster?</a></p>
				<p class="muted small">
					Drag to move around, scroll or pinch to zoom. Pick a room to see who is in it, and pick it
					again to go in.
				</p>

				<section>
					<h3>Around now</h3>
					<p class="small muted">
						<Roll value={people.length} />
						{people.length === 1 ? 'person' : 'people'} across the site.
					</p>
					<ul class="rows">
						{#each people as p (p.key)}
							{@render row(p)}
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</Skeleton>
{/if}

<style>
	/* What the panel holds where it is waited for, spaced as the panel spaces things. */
	.stack {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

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
		flex: none;
		width: 32px;
		margin: -4px -6px -4px 0;
		padding: 0;
		color: var(--text-secondary);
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

	.status {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: -8px;
		font-size: calc(0.9rem * var(--mono-scale));
		font-weight: 500;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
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

	button.row:hover {
		background: var(--bg-tertiary);
	}

	/* A row of bones is not there to be pressed. */
	li.row {
		cursor: default;
	}

	.row.sub {
		align-items: flex-start;
		padding-block: 8px;
		color: var(--text-primary);
		text-decoration: none;
	}

	.row.sub .swatch {
		margin-top: 5px;
	}

	.sub-text {
		display: grid;
		min-width: 0;
	}

	.sub-blurb {
		color: var(--text-secondary);
	}

	.row-name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.go {
		flex: 1;
	}

	.facts {
		display: grid;
		gap: 4px;
		font-size: 0.94rem;
		color: var(--text-secondary);
	}

	/* A phone's sheet: what the room is and the way in, with the rest left for the room itself. */
	@media (max-width: 760px) {
		.stack {
			gap: 12px;
		}

		h2 {
			font-size: 1.3rem;
		}

		.close {
			width: 40px;
			margin: -6px -10px -6px 0;
		}

		.go {
			min-height: 48px;
			font-size: 1rem;
		}

		.lately {
			display: none;
		}
	}
</style>
