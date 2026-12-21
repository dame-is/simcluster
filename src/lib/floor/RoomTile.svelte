<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Person } from '#lib/data/presence.svelte.ts';
	import { newWords, shownCount } from '#lib/news/news.ts';
	import { CELL, subColor, type Cells, type Room, type Subroom } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import { pop } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import Wip from '#lib/ui/Wip.svelte';

	/**
	 * A room on the floor: a rectangle of cells in the room's colour, with its
	 * name, how many are in it, and their discs. Pressing it picks it; the
	 * arrow goes in. A room someone may not go into yet is hatched and
	 * padlocked, with nobody shown in it. To someone outside the group, an
	 * open room says so instead of how many are in it, since who is around
	 * shows only to members.
	 *
	 * A room with rooms inside it draws them as doors in its middle, stacked
	 * in a tall tile and side by side in a wide one, and each door goes
	 * straight in.
	 *
	 * While it is still being found out who is looking (`pending`), a
	 * members' room is drawn neither shut nor open: there is a bone where its
	 * line will be, its way in is faint, and its doors wait. So a member
	 * coming back is never shown locked doors that then open.
	 *
	 * And while it is still being found out who is around (`looking`), a room
	 * nobody has been found in yet has a bone where "Quiet" would be: it is
	 * not known to be quiet. Whoever has been found in it is counted already.
	 *
	 * A room that is shut says so when it is pressed: it shakes its head,
	 * once. It is still picked, so the panel can say what would open it.
	 *
	 * In a window that shows only part of the floor, one room at a time is
	 * the one the window is facing (`facing`): it stands a little forward of
	 * the rest, and it is where the floor comes to rest when it is let go.
	 *
	 * A room with something new in it since the member last looked
	 * (`news`, src/lib/news/) wears a tag on its top edge in its own ink
	 * saying how many, with a faint ring that goes out from it now and then.
	 *
	 * While the member has the tour out (src/lib/tour/), a room they have gone
	 * into wears a tick on its top edge at the left, and the room the tour
	 * suggests next a tag that says so (`toured`).
	 */
	let {
		room,
		cells,
		people,
		picked,
		facing = false,
		locked = false,
		building = false,
		unseen = false,
		pending = false,
		looking = false,
		inner = [],
		news = 0,
		arriving = new Set(),
		toured = null,
		onpick,
		onenter
	}: {
		room: Room;
		cells: Cells;
		people: Person[];
		picked: boolean;
		facing?: boolean;
		locked?: boolean;
		/** Locked because it is still being built: marked as under construction, not members only. */
		building?: boolean;
		unseen?: boolean;
		pending?: boolean;
		looking?: boolean;
		inner?: Subroom[];
		news?: number;
		/** Those flying in, whose discs wait out of sight till they land (Roamers.svelte). */
		arriving?: ReadonlySet<string>;
		/** Where the room stands on the tour, while it is out: gone into, next, or neither (null). */
		toured?: 'seen' | 'next' | null;
		onpick: () => void;
		onenter: () => void;
	} = $props();

	/** Not known yet whether this person may go in. */
	const unsure = $derived(locked && pending);
	/** Open, and nobody found in it, but not known yet whether anyone is. */
	const unknown = $derived(looking && !locked && !unseen && people.length === 0);
	/** Shut, and known to be. */
	const shut = $derived(locked && !pending);
	const status = $derived(
		unsure
			? 'Finding out whether you can go in'
			: building
				? 'Under construction'
				: locked
					? 'Members only'
					: unseen
						? 'Open to all'
						: people.length
							? `${people.length} ${room.doing}`
							: looking
								? 'Looking for who is here'
								: 'Quiet'
	);
	// As many discs as fit beside the arrow; the rest are a number.
	const room4 = $derived(Math.max(1, Math.floor((cells.w * CELL - 28 - 44) / 30)));
	const shown = $derived(people.length > room4 ? people.slice(0, room4 - 1) : people);

	/** Whether the line under the name is a count of who is in the room. */
	const counted = $derived(!unsure && !locked && !unseen && people.length > 0);

	/** How many new things to tag the room with: none in a room that is shut. */
	const fresh = $derived(locked ? 0 : news);

	/** Whether the room is saying no just now. */
	let refusing = $state(false);
</script>

<div
	class="tile"
	data-room={room.id}
	data-refusing={refusing || undefined}
	data-picked={picked || undefined}
	data-facing={facing || undefined}
	data-locked={shut || undefined}
	data-pending={unsure || undefined}
	style:left="{cells.x * CELL}px"
	style:top="{cells.y * CELL}px"
	style:width="{cells.w * CELL}px"
	style:height="{cells.h * CELL}px"
	style:--room={room.color}
	style:--on-room={room.on}
	onanimationend={(event) => {
		if (event.target === event.currentTarget) refusing = false;
	}}
>
	<button
		class="face"
		type="button"
		aria-pressed={picked}
		aria-label="{room.name}. {status}.{fresh ? ` ${newWords(fresh)}.` : ''}{toured === 'seen'
			? ' Ticked off on the tour.'
			: toured === 'next'
				? ' Next on the tour.'
				: ''} {picked ? 'Press again to go in.' : 'Press for a closer look.'}"
		onclick={() => {
			if (shut && !picked) refusing = true;
			onpick();
		}}
	>
		<span class="name display">{room.name}</span>
		<span class="status mono">
			{#if unsure || unknown}
				<i class="bone" style:--bone-w="6.5em" aria-hidden="true"></i>
			{:else}
				{#if building}<Wip size={12} />{:else if locked}<Lock size={12} />{/if}
				{#if counted}
					<span><Roll value={people.length} /> {room.doing}</span>
				{:else}
					{status}
				{/if}
			{/if}
		</span>
	</button>
	{#if fresh}
		<span class="news mono" aria-hidden="true"><Roll value={shownCount(fresh)} /> new</span>
	{/if}
	{#if toured === 'seen'}
		<span class="toured" aria-hidden="true" out:pop>
			<svg viewBox="0 0 16 16">
				<path
					d="M3.5 8.5 6.5 11.5 12.5 4.5"
					fill="none"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		</span>
	{:else if toured === 'next'}
		<span class="toured next mono" aria-hidden="true" out:pop>Next</span>
	{/if}
	{#if inner.length && !locked}
		<ul class="inner" aria-label="Inside {room.name}">
			{#each inner as sub (sub.id)}
				<li>
					<a class="door" href={resolve(sub.path)} style:--sub={subColor(sub)}>
						<i aria-hidden="true"></i>
						<span class="door-name">{sub.name}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
	{#if !shut}
		<div class="who" aria-hidden="true">
			{#each shown as person (person.key)}
				<span
					class="seat"
					data-seat={person.key}
					data-arriving={arriving.has(person.key) || undefined}
				>
					<Disc {person} size={26} />
				</span>
			{/each}
			{#if shown.length < people.length}
				<span class="more">+<Roll value={people.length - shown.length} /></span>
			{/if}
		</div>
	{/if}
	<a
		class="enter"
		href={resolve(room.path)}
		aria-label={building
			? `${room.name} is under construction`
			: shut
				? `${room.name} is for members`
				: `Go into ${room.name}`}
		onclick={(event) => {
			event.preventDefault();
			onenter();
		}}
	>
		{#if building}
			<Wip size={14} />
		{:else if shut}
			<Lock size={14} />
		{:else}
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path
					d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
				/>
			</svg>
		{/if}
	</a>
</div>

<style>
	.tile {
		position: absolute;
		container-type: size;
		--fill: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		background: var(--fill);
		border: 1.5px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-card);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-panel) var(--ease-soft),
			opacity var(--motion-panel) var(--ease-soft);
	}

	/* The one the window is facing stands forward: its edge in the room's own colour, and a shadow under it. */
	.tile[data-facing] {
		border-color: var(--room);
		box-shadow: var(--shadow-pop);
	}

	.tile:hover,
	.tile[data-picked] {
		background: color-mix(in srgb, var(--room) 8%, var(--fill));
	}

	/*
	 * A shut room, pressed: a shake of the head, side to side and smaller each
	 * time. A press also brings the floor over to the room, so the shake waits
	 * until that has all but arrived; in the middle of it, it would not be seen.
	 */
	.tile[data-refusing] {
		animation: refuse var(--motion-travel) linear 300ms;
	}

	/* The floor says how far it is zoomed (--k), so the shake is the same few pixels on the screen at any zoom. */
	@keyframes refuse {
		20% {
			translate: calc(-5px / var(--k, 1)) 0;
		}

		40% {
			translate: calc(4px / var(--k, 1)) 0;
		}

		60% {
			translate: calc(-3px / var(--k, 1)) 0;
		}

		80% {
			translate: calc(2px / var(--k, 1)) 0;
		}
	}

	.tile[data-picked] {
		outline: 2.5px solid var(--text-primary);
		outline-offset: 3px;
	}

	.face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		padding: 12px 14px;
		text-align: left;
		background: none;
		border: 0;
		border-radius: inherit;
		cursor: pointer;
	}

	.face:focus-visible {
		outline-offset: 4px;
	}

	.name {
		font-size: clamp(17px, 11.5cqw, 30px);
		line-height: 1.05;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.status {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		/* The floor sets --status-size where it is drawn small, so this stays readable there. */
		font-size: calc(var(--status-size, 14px) * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
	}

	/*
	 * Locked: hatched in the room's colour, the padlock where the way in was.
	 * The hatching is a layer of its own, so that it can come in gently once
	 * it is known the room is shut.
	 */
	.tile::before {
		position: absolute;
		inset: 0;
		content: '';
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 9px,
			color-mix(in srgb, var(--room) 14%, transparent) 9px 10.5px
		);
		border-radius: inherit;
		opacity: 0;
		transition: opacity var(--motion-panel) var(--ease-soft);
		pointer-events: none;
	}

	.tile[data-locked]::before {
		opacity: 1;
	}

	/* Not known yet whether this one is shut: the way in is there, but faint. */
	.tile[data-pending] .enter {
		opacity: 0.45;
	}

	.tile[data-locked] .enter {
		color: var(--text-secondary);
		background: var(--bg-elevated);
		border: 1.5px solid color-mix(in srgb, var(--room) 50%, var(--border-medium));
	}

	.tile[data-locked] .enter:hover {
		color: var(--on-room);
		background: var(--room);
	}

	/* Doors to the rooms inside: under the name, clear of the discs and the way in. */
	.inner {
		position: absolute;
		inset: 66px 12px 50px;
		display: grid;
		grid-auto-rows: minmax(0, 1fr);
		gap: 6px;
	}

	@container (aspect-ratio > 1.4) {
		.inner {
			grid-auto-flow: column;
			grid-auto-columns: minmax(0, 1fr);
			grid-auto-rows: auto;
		}
	}

	.inner li {
		display: grid;
		min-height: 0;
	}

	.door {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 0 10px;
		font-size: 14px;
		font-weight: 700;
		color: color-mix(in srgb, var(--sub) var(--name-mix), var(--text-primary));
		text-decoration: none;
		background: var(--bg-elevated);
		border: 1.5px solid color-mix(in srgb, var(--sub) 55%, var(--tile-edge-base));
		border-radius: var(--radius-control);
	}

	.door:hover {
		color: var(--text-primary);
		background: color-mix(in srgb, var(--sub) 14%, var(--bg-elevated));
	}

	.door i {
		flex: none;
		width: 9px;
		height: 9px;
		background: var(--sub);
		border-radius: 50%;
	}

	.door-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Side by side, each door has a third of the width, so its name gets as much of it as it can. */
	@container (aspect-ratio > 1.4) {
		.door {
			gap: 6px;
			padding: 0 8px;
			font-size: 13px;
		}
	}

	.who {
		position: absolute;
		left: 12px;
		bottom: 12px;
		display: flex;
		align-items: center;
		gap: 4px;
		pointer-events: none;
	}

	/* Each disc, by who it is, for one flying in to find; out of sight till it lands. */
	.seat {
		display: contents;
	}

	.seat[data-arriving] {
		visibility: hidden;
	}

	.more {
		margin-left: 2px;
		font-size: 12px;
		font-weight: 700;
		color: var(--text-secondary);
	}

	.enter {
		position: absolute;
		right: 10px;
		bottom: 10px;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		color: var(--bg-primary);
		background: var(--text-primary);
		border-radius: var(--radius-control);
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	.enter:hover {
		color: var(--on-room);
		background: var(--room);
	}

	/*
	 * Something new: a tag on the tile's top edge, near its right end, in the
	 * room's ink, ringed in the floor's paper so it stands off the edge it
	 * sits on. It grows in when it comes, and now and then a faint ring goes
	 * out from it. Its type is sized as the line under the name is, so it can
	 * be read where the floor opens small.
	 */
	.news {
		position: absolute;
		top: 0;
		right: 12px;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		padding: 0.18em 0.5em 0.2em;
		font-size: calc(var(--status-size, 14px) * 0.9 * var(--mono-scale));
		font-weight: 700;
		line-height: 1.2;
		white-space: nowrap;
		color: var(--on-room);
		background: var(--room);
		border-radius: var(--radius-control);
		box-shadow: 0 0 0 2px var(--bg-primary);
		translate: 0 -50%;
		pointer-events: none;
		transition: scale var(--motion-panel) var(--ease-soft);
		animation: ring 4.8s var(--ease-soft) 1.2s infinite;
	}

	@starting-style {
		.news {
			scale: 0.5;
		}
	}

	/*
	 * Where the room stands on the tour, on the top edge at the left: a tick
	 * in the room's ink once it has been gone into, or a tag in the site's ink
	 * on the room suggested next, which a ring goes out from now and then as
	 * from the count of what is new. Sized as the count is, for the same reason.
	 */
	.toured {
		position: absolute;
		top: 0;
		left: 12px;
		z-index: 1;
		display: grid;
		place-items: center;
		width: calc(var(--status-size, 14px) * 1.45);
		height: calc(var(--status-size, 14px) * 1.45);
		color: var(--on-room);
		background: var(--room);
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--bg-primary);
		translate: 0 -50%;
		pointer-events: none;
		transition: scale var(--motion-panel) var(--ease-soft);
	}

	.toured svg {
		width: 70%;
		height: 70%;
	}

	.toured.next {
		--room: var(--text-primary);
		--on-room: var(--bg-elevated);
		width: auto;
		height: auto;
		padding: 0.18em 0.5em 0.2em;
		font-size: calc(var(--status-size, 14px) * 0.9 * var(--mono-scale));
		font-weight: 700;
		line-height: 1.2;
		border-radius: var(--radius-control);
		animation: ring 4.8s var(--ease-soft) 0.6s infinite;
	}

	@starting-style {
		.toured {
			scale: 0.5;
		}
	}

	@keyframes ring {
		0%,
		40%,
		100% {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 2px color-mix(in srgb, var(--room) 0%, transparent);
		}

		6% {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 4px color-mix(in srgb, var(--room) 45%, transparent);
		}

		30% {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 12px color-mix(in srgb, var(--room) 0%, transparent);
		}
	}
</style>
