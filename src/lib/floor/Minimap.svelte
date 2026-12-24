<script lang="ts">
	import { resolve } from '$app/paths';
	import { nameOf, type Person, type Place } from '#lib/data/presence.svelte.ts';
	import { inkColor } from '#lib/data/text.ts';
	import { news } from '#lib/news/news.svelte.ts';
	import { newWords, shownCount } from '#lib/news/news.ts';
	import { FLOOR, placesIn, ROOMS, roomById, type Room, type RoomId } from '#lib/rooms.ts';
	import { HOME_PATH } from '#lib/ui/HomeIcon.svelte';
	import { DOT, FLUSH, freshTag, LABEL, mapName, names, placeAll, VIEW } from './minimap.ts';
	import { pathOf, seek } from './seek.svelte.ts';

	/**
	 * Home's floor drawn small: every room in its ink where it stands on Home,
	 * with its name written small along its top (the inks alone repeat), the
	 * square in the middle for Home itself, and a dot for everyone who is
	 * around. Pressing a room goes into it, the middle goes Home, and a dot
	 * goes to where that person is (seek.svelte.ts). The line under the map
	 * says what is pointed at, or with nothing pointed at, where you are.
	 *
	 * The dots are for a pointer only: they are small, and whatever holds the
	 * map also lists the same people as links that a keyboard and a thumb can
	 * reach (MinimapCorner.svelte, src/lib/ui/Overview.svelte). That list can
	 * point someone out on the map (`lit`).
	 *
	 * A room with something new in it carries how many, as its tile on Home
	 * does (src/lib/news). The room this tab is in does not: it is being
	 * looked at.
	 *
	 * Round the rooms it leaves half a cell clear. Set among rows in a sheet,
	 * that made it narrower than everything above and below it, so there it
	 * is drawn out to its sides (`flush`): the rooms at each end stand on the
	 * edges of its box.
	 */
	let {
		people,
		here,
		lit = null,
		flush = false,
		onjump
	}: {
		people: Person[];
		/** Where this tab is. */
		here: Place;
		/** Someone to point out, by their key: the one a list beside the map has lit. */
		lit?: string | null;
		/** Drawn out to the sides of its box, with nothing left clear there. */
		flush?: boolean;
		/** Called as a room, the middle or a dot is pressed, before the page changes. */
		onjump?: () => void;
	} = $props();

	const view = $derived(flush ? FLUSH : VIEW);

	type Pointed = { room: Room } | { home: true } | { person: Person };
	let pointed = $state<Pointed | null>(null);

	const laid = $derived(placeAll(people));
	const me = $derived(people.find((p) => p.you) ?? null);
	const peopleIn = (place: Place) => people.filter((p) => p.place === place);
	/** Who is behind a room's tile: in the room, and in the rooms inside it. */
	const peopleBehind = (room: Room) =>
		people.filter((p) => placesIn(room.id).includes(p.place as RoomId));
	/** Whether this tab is in a room, or in one inside it. */
	const hereIn = (room: Room) => placesIn(room.id).includes(here as RoomId);
	const whereIs = (place: Place) => {
		const room = roomById(place);
		return room ? `in ${room.name}` : 'between rooms';
	};

	/** Who is somewhere, in words: everyone else first, then you. */
	function who(list: Person[]): string {
		if (list.length === 1 && list[0].you) return 'just you';
		const others = list.filter((p) => !p.you).map(nameOf);
		return names(list.some((p) => p.you) ? [...others, 'you'] : others);
	}

	const freshIn = (room: Room) =>
		placesIn(room.id).reduce((sum, id) => sum + (id === here ? 0 : (news.byRoom[id] ?? 0)), 0);

	function roomLabel(room: Room): string {
		const there = peopleBehind(room);
		const inside = there.length ? `${there.length} ${room.doing}: ${who(there)}` : 'nobody here';
		const fresh = freshIn(room);
		return `${room.name}, ${fresh ? `${newWords(fresh)}, ` : ''}${inside}${hereIn(room) ? '. You are here' : ''}`;
	}

	const between = $derived(peopleIn('floor'));
	const homeLabel = $derived(
		`Home, ${between.length ? `${between.length} between rooms: ${who(between)}` : 'nobody between rooms'}`
	);

	const caption = $derived.by(
		(): { swatch?: string; on?: string; title: string; line: string; fresh?: number } => {
			if (pointed && 'room' in pointed) {
				const there = peopleBehind(pointed.room);
				return {
					swatch: pointed.room.color,
					on: pointed.room.on,
					title: pointed.room.name,
					line: there.length ? who(there) : 'nobody here',
					fresh: freshIn(pointed.room)
				};
			}
			if (pointed && 'home' in pointed) {
				return {
					title: 'Home',
					line: between.length ? `${who(between)} between rooms` : 'nobody between rooms'
				};
			}
			const person = pointed?.person ?? (lit ? people.find((p) => p.key === lit) : undefined);
			if (person) {
				return {
					swatch: roomById(person.place)?.color,
					title: nameOf(person),
					line: whereIs(person.place)
				};
			}
			return {
				swatch: roomById(here)?.color,
				title: 'You',
				line: `${whereIs(here)}${me?.hidden ? ', hidden from others' : ''}`
			};
		}
	);

	const point = (what: Pointed) => ({
		onpointerenter: () => (pointed = what),
		onpointerleave: () => (pointed = null),
		onfocus: () => (pointed = what),
		onblur: () => (pointed = null)
	});

	const GLYPH = HOME_PATH;
	const glyphSize = 2.2;
	const glyphAt = {
		x: FLOOR.centre.x + FLOOR.centre.w / 2 - glyphSize / 2,
		y: FLOOR.centre.y + FLOOR.centre.h / 2 - glyphSize / 2
	};
</script>

<figure class="minimap" data-flush={flush || undefined}>
	<svg
		viewBox="{view.x} {view.y} {view.w} {view.h}"
		style:aspect-ratio="{view.w} / {view.h}"
		role="group"
		aria-label="The rooms, and who is in each"
	>
		<a
			class="home"
			href={resolve('/')}
			aria-label={homeLabel}
			aria-current={here === 'floor' ? 'location' : undefined}
			onclick={() => onjump?.()}
			{...point({ home: true })}
		>
			<rect
				x={FLOOR.centre.x + 0.4}
				y={FLOOR.centre.y + 0.4}
				width={FLOOR.centre.w - 0.8}
				height={FLOOR.centre.h - 0.8}
				rx="0.3"
			/>
			<path
				class="glyph"
				d={GLYPH}
				transform="translate({glyphAt.x} {glyphAt.y}) scale({glyphSize / 16})"
			/>
		</a>

		{#each ROOMS as room (room.id)}
			{const fresh = $derived(freshIn(room))}
			{const tag = $derived(fresh ? freshTag(room.cells, shownCount(fresh)) : null)}
			<a
				class="room"
				href={resolve(room.path)}
				style:--room={room.color}
				style:--on-room={room.on}
				data-here={hereIn(room) || undefined}
				aria-current={hereIn(room) ? 'location' : undefined}
				aria-label={roomLabel(room)}
				onclick={() => onjump?.()}
				{...point({ room })}
			>
				<rect
					x={room.cells.x}
					y={room.cells.y}
					width={room.cells.w}
					height={room.cells.h}
					rx="0.3"
				/>
				<!-- Its own box, so a name that runs on (in a stand-in font, say) is cut short of the edge. -->
				<svg
					x={room.cells.x}
					y={room.cells.y}
					width={room.cells.w - LABEL.end}
					height={room.cells.h}
					aria-hidden="true"
				>
					<text
						class="name"
						x={LABEL.inset}
						y={LABEL.inset + LABEL.size / 2}
						font-size={LABEL.size}
					>
						{mapName(room)}
					</text>
				</svg>
				{#if tag}
					<g class="fresh" aria-hidden="true">
						<rect class="pill" x={tag.x} y={tag.y} width={tag.w} height={tag.h} rx={tag.h / 2} />
						<text x={tag.x + tag.w / 2} y={tag.y + tag.h / 2} font-size={tag.size}>
							{shownCount(fresh)}
						</text>
					</g>
				{/if}
			</a>
		{/each}

		<!-- Mouse shortcuts only: the same people are links in whatever holds the map. -->
		<g class="people" aria-hidden="true">
			{#each laid.dots as { person, at } (person.key)}
				<g
					class="person"
					data-you={person.you || undefined}
					data-lit={person.key === lit ||
						(pointed && 'person' in pointed && pointed.person.key === person.key) ||
						undefined}
					style:transform="translate({at.x}px, {at.y}px)"
				>
					<circle class="halo" r={DOT + 0.5} />
					{#if person.you}
						<circle class="ring" data-hidden={person.hidden || undefined} r={DOT + 0.14} />
						<circle class="dot" r={DOT} style:fill={inkColor(person.ink)} />
					{:else}
						<a
							href={resolve(pathOf(person.place))}
							tabindex="-1"
							aria-label="Go to {nameOf(person)}, {whereIs(person.place)}"
							onclick={() => {
								seek.find(person.did);
								onjump?.();
							}}
							onpointerenter={() => (pointed = { person })}
							onpointerleave={() => (pointed = null)}
						>
							<circle class="hit" r={DOT + 0.4} />
							<circle class="dot" r={DOT} style:fill={inkColor(person.ink)} />
						</a>
					{/if}
				</g>
			{/each}
			{#each laid.more as more (more.place)}
				<text class="more" x={more.at.x} y={more.at.y}>+{more.count}</text>
			{/each}
		</g>
	</svg>

	<figcaption class="caption" aria-hidden="true">
		{#if caption.swatch}<i class="swatch" style:--room={caption.swatch}></i>{/if}
		<span class="title">{caption.title}</span>
		{#if caption.fresh}
			<span class="new mono" style:--room={caption.swatch} style:--on-room={caption.on}>
				{shownCount(caption.fresh)} new
			</span>
		{/if}
		<span class="line">{caption.line}</span>
	</figcaption>
</figure>

<style>
	.minimap {
		display: grid;
		gap: 6px;
		min-width: 0;
		margin: 0;
	}

	svg {
		display: block;
		width: 100%;
		height: auto;
		/* As wide for its height as what it shows, which is set on it. A ring at the edge of a room by the edge of the map is not cut off. */
		overflow: visible;
	}

	a {
		outline: none;
		cursor: pointer;
	}

	/* ─── The rooms, as on Home: a tint of the room's ink, edged in more of it ─── */

	rect {
		vector-effect: non-scaling-stroke;
		stroke-width: 1px;
		transition:
			fill var(--motion-quick) var(--ease-soft),
			stroke var(--motion-quick) var(--ease-soft);
	}

	.room rect {
		fill: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		stroke: color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
	}

	.room:hover rect {
		fill: color-mix(in srgb, var(--room) calc(var(--tile-mix) + 14%), var(--bg-elevated));
		stroke: var(--room);
	}

	.room[data-here] rect {
		fill: color-mix(in srgb, var(--room) calc(var(--tile-mix) + 22%), var(--bg-elevated));
		stroke: var(--room);
		stroke-width: 2px;
	}

	.name {
		font-family: var(--font-sans);
		font-variation-settings: var(--sans-axes);
		font-weight: 700;
		dominant-baseline: central;
		fill: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		pointer-events: none;
		user-select: none;
	}

	.fresh {
		pointer-events: none;
		transform-box: fill-box;
		transform-origin: center;
		transition: scale var(--motion-quick) var(--ease-soft);
	}

	@starting-style {
		.fresh {
			scale: 0.4;
		}
	}

	.room .fresh .pill {
		fill: var(--room);
		stroke: var(--bg-elevated);
		stroke-width: 2px;
	}

	.fresh text {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
		fill: var(--on-room);
		user-select: none;
	}

	.home rect {
		fill: var(--bg-elevated);
		stroke: var(--border-medium);
	}

	.home:hover rect,
	.home[aria-current] rect {
		stroke: var(--border-strong);
	}

	.glyph {
		fill: none;
		stroke: var(--text-tertiary);
		stroke-width: 1px;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}

	.home:hover .glyph {
		stroke: var(--text-primary);
	}

	.room:focus-visible rect,
	.home:focus-visible rect {
		stroke: var(--text-accent);
		stroke-width: 2.5px;
	}

	/* ─── The people ─── */

	.person {
		transition:
			transform var(--motion-travel) var(--ease-move),
			opacity var(--motion-panel) var(--ease-soft);
	}

	@starting-style {
		.person {
			opacity: 0;
		}
	}

	/* Your own dot is not a way anywhere: a press goes through it to the room it is in. */
	.person[data-you] {
		pointer-events: none;
	}

	.dot {
		stroke: var(--bg-elevated);
		stroke-width: 0.16;
	}

	.hit {
		fill: transparent;
	}

	.ring {
		fill: none;
		stroke: var(--text-primary);
		stroke-width: 0.16;
	}

	.ring[data-hidden] {
		stroke: var(--text-secondary);
		stroke-dasharray: 0.3 0.22;
	}

	/* Someone pointed out, here or in a list beside the map: a ring that breathes round them. */
	.halo {
		fill: none;
		stroke: var(--text-primary);
		stroke-width: 0.2;
		opacity: 0;
		transform-box: fill-box;
		transform-origin: center;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.person[data-lit] .halo {
		opacity: 1;
		animation: breathe 1.4s var(--ease-soft) infinite alternate;
	}

	@keyframes breathe {
		to {
			scale: 1.3;
			opacity: 0.4;
		}
	}

	.more {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: 1.05px;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
		fill: var(--text-secondary);
	}

	/* ─── What is pointed at ─── */

	.caption {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 1.35em;
		font-size: 0.84rem;
		line-height: 1.35;
		white-space: nowrap;
	}

	/* Drawn out to its sides, the map is wider than what is written round it: the line under it keeps to the words (--map-inset, from whatever holds the map). */
	.minimap[data-flush] .caption {
		padding-inline: var(--map-inset, 0);
	}

	.swatch {
		flex: none;
		width: 9px;
		height: 9px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}

	.title {
		flex: none;
		font-weight: 700;
	}

	.new {
		flex: none;
		padding: 0 5px;
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1.5;
		color: var(--on-room);
		background: var(--room);
		border-radius: 999px;
	}

	.line {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-secondary);
	}

	@media (prefers-reduced-motion: reduce) {
		.person {
			transition: none;
		}

		.person[data-lit] .halo {
			animation: none;
		}
	}
</style>
