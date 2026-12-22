<script lang="ts">
	import { resolve } from '$app/paths';
	import { access, building, locked, whoGetsIn } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { roomFacts } from '#lib/data/facts.ts';
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { news } from '#lib/news/news.svelte.ts';
	import { newWords } from '#lib/news/news.ts';
	import { subColor, subroomsOf, type Room } from '#lib/rooms.ts';
	import {
		BLUESKY_HANDLE,
		BLUESKY_URL,
		GROUP_NAME,
		SITE_LINE,
		SITE_STANDING,
		SITE_STATE
	} from '#lib/site.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import PersonName from '#lib/ui/PersonName.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Wip from '#lib/ui/Wip.svelte';
	import PresenceCard from './PresenceCard.svelte';

	/**
	 * What Home says about whatever is picked on it: a room's details when a
	 * room is, a person's ID card when a person is. It is what the card beside
	 * the picked thing holds, and on a phone the sheet over the floor's foot,
	 * which says less.
	 *
	 * With nothing picked it speaks only to someone who is not in the group:
	 * which rooms are open to them, and how to join. That is the note in the
	 * corner of a wide window, and a phone's sheet. A member needs no such
	 * word, and is shown who is around instead (Around.svelte, and the
	 * overview the site's mark opens).
	 *
	 * Someone who is not signed in is told first what the site is: a hangout
	 * for the simcluster, which nobody runs and the site doesn't speak for
	 * (SITE_STANDING in src/lib/site.ts). A phone's sheet opens with the
	 * site's line, so it leaves "a hangout" out. They are also told, in a line
	 * at the note's foot, that the site is a work in progress, and where to
	 * follow it: the group's account on Bluesky, and the code. It is one line,
	 * because the floor is fitted in what the note leaves clear.
	 *
	 * It does not list the rooms: the floor is that list, and the site's
	 * tools have it in words. Signing in is the site's own button, not a box
	 * here.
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
	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);
	const people = $derived(presence.people);
	const inside = $derived(room ? people.filter((p) => p.place === room.id) : []);
	const shut = $derived(room ? locked(room) : false);
	/** Shut because it is still being built (UNDER_CONSTRUCTION in src/lib/rooms.ts). */
	const unbuilt = $derived(room ? building(room) : false);
	const facts = $derived(room && !shut ? roomFacts(room.id, store.db, store.me, clock.now) : []);
	/** How many new things the room holds since the member last looked in it. */
	const fresh = $derived(room && !shut ? (news.byRoom[room.id] ?? 0) : 0);
	// Who is around shows only to members, so an open room tells a visitor that it is open instead.
	const status = $derived(
		!room
			? ''
			: unbuilt
				? 'Under construction'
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
			<Disc person={p} size={26} badge={false} />
			<PersonName person={p} />
			{#if p.you}<span class="pill">{p.hidden ? 'you, hidden' : 'you'}</span>{/if}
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
		{#if unbuilt}<Wip size={12} />{:else if shut}<Lock size={12} />{/if}
		{#if !shut && now.kind === 'member' && inside.length}
			<span><Roll value={inside.length} /> {room.doing}</span>
		{:else}
			{status}
		{/if}
	</p>
	{#if fresh}
		<p class="fresh mono" style:--room={room.color}>
			<i aria-hidden="true"></i>{newWords(fresh)}
		</p>
	{/if}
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
	<PresenceCard {person} {onroom} {close} />
{:else if now.kind === 'out'}
	<!-- A phone's sheet says what the place is. The mark over it has its name, and the dock under it the button that signs in. -->
	{#if display.phone}<p>{SITE_LINE}</p>{/if}
	<p class={['small', display.phone && 'muted']}>
		{#if !display.phone}A hangout for the simcluster.{/if}
		{SITE_STANDING}
		<a href={resolve('/about')}>What is the simcluster?</a>
	</p>
	<p class={['small', display.phone && 'muted']}>{whoGetsIn(groupName)}</p>
	<p class="follow mono">
		<span class="state"><Wip size={12} />{SITE_STATE}</span>
		<span class="links">
			<a
				href={client.link(BLUESKY_URL)}
				rel="noopener noreferrer"
				aria-label="@{BLUESKY_HANDLE} on Bluesky"
			>
				@{BLUESKY_HANDLE}
			</a>
			<a href={resolve('/tangled')} aria-label="Tangled: the code, and where to report or suggest">
				Tangled
			</a>
		</span>
	</p>
{:else if now.kind === 'unknown'}
	<p>{now.error}</p>
	<div class="actions">
		<button
			class="btn"
			data-kind="primary"
			data-size="small"
			type="button"
			disabled={group.busy}
			onclick={() => group.loadStanding()}
		>
			Try again
		</button>
	</div>
{:else if now.kind === 'outsider'}
	<p>
		Hi {account.handle ? `@${account.handle}` : account.name}! The members’ rooms are locked until
		you’re in the group, but the rest of the site is open.
	</p>
	<div class="actions">
		<a class="btn" data-kind="primary" data-size="small" href={resolve('/group')}>
			{group.invites.length ? 'See your invitation' : 'How to join'}
		</a>
		<button
			class="btn"
			data-kind="quiet"
			data-size="small"
			type="button"
			disabled={account.busy}
			onclick={() => account.signOut()}
		>
			Not you? Sign out
		</button>
	</div>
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

	/* Something new since the member last looked: under the line of who is here, marked in the room's ink. */
	.fresh {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-top: -8px;
		font-size: calc(0.9rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-primary);
	}

	.fresh i {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--room);
		border-radius: 2px;
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--room) 25%, transparent);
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
		background: var(--bg-secondary);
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

	/* The line at the foot of the note to a visitor: the state the site is in, as the mark's tile has it, and where to follow it. */
	.follow,
	.links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 14px;
	}

	/* Where the line is too narrow for both, the links go under the state together, not one by one. */
	.follow {
		padding-top: 8px;
		font-size: calc(0.86rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
		border-top: 1px solid var(--border-subtle);
	}

	.state {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	/* A phone's sheet: what the room is and the way in, with the rest left for the room itself. */
	@media (max-width: 760px) {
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
