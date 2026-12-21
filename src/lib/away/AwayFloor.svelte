<script lang="ts">
	import { count } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import { FLOOR, ROOMS, type Room, type RoomId } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { upTo, type RoomPart } from './away.ts';

	/**
	 * Home's floor, small, as it was while the member was away: each room
	 * where it stands on Home, and in the ones where something was added,
	 * how much (on its top edge, where Home puts what is new) and the faces
	 * of who added it. The busier a room was, the deeper its ink. A room
	 * where nothing was added says it was quiet. The rooms the summary does
	 * not count (the Feed, the Map and the rest, which read public data, and
	 * Rainshare) are drawn faint, so the floor is the one the member knows.
	 *
	 * The square in the middle is the member: what came for them.
	 *
	 * Each room with something in it, and the middle, is a button that puts
	 * it beside the floor (./AwaySummary.svelte), and the one there now is
	 * ringed. Drawn as it stood at `at`, for the summary's replay: a room
	 * fills as things are added to it and a face comes in with the first
	 * thing each person added. Its words say how it ended, whatever is drawn.
	 */
	let {
		parts,
		at = Infinity,
		picked,
		me = null,
		forYou = 0,
		controls,
		onpick
	}: {
		parts: readonly RoomPart[];
		/** When it is drawn as of: the time away played back, or for good (Infinity). */
		at?: number;
		/** The room beside the floor, or the middle ('you'). */
		picked: RoomId | 'you';
		me?: Author | null;
		/** How many things came for the member. */
		forYou?: number;
		/** The id of what a press changes, beside the floor. */
		controls?: string;
		onpick: (stop: RoomId | 'you') => void;
	} = $props();

	/** How many faces a room shows at most, by how wide it is: the rest are beside the floor. */
	const facesFor = (room: Room) => (room.cells.w >= 9 ? 6 : 4);

	const partOf = (room: Room) => parts.find((p) => p.room === room.id);
	/** The busiest room's count, which the others' ink is measured against. */
	const top = $derived(Math.max(1, ...parts.map((p) => p.count)));

	/** When each person first added something to each room. */
	const firsts = $derived(
		new Map(
			parts.map((part) => {
				const first = new Map<string, number>();
				for (const { at, by } of part.moments) if (!first.has(by.id)) first.set(by.id, at);
				return [part.room, first] as const;
			})
		)
	);

	/** A room's place on the floor, in cells from the floor's top left (less the half cell Home keeps clear). */
	const place = ({ x, y, w, h }: Room['cells']) =>
		`--x: ${x - 0.5}; --y: ${y - 0.5}; --w: ${w}; --h: ${h}`;
</script>

<div class="frame">
	<div class="floor" role="group" aria-label="The rooms, and what was added to each">
		{#each ROOMS as room (room.id)}
			{const part = $derived(partOf(room))}
			{#if part}
				{const shown = $derived(upTo(part.moments, at))}
				{const arrived = $derived(
					part.people.filter((p) => (firsts.get(part.room)?.get(p.id) ?? 0) <= at)
				)}
				<button
					class="tile live"
					type="button"
					style={place(room.cells)}
					style:--room={room.color}
					style:--on-room={room.on}
					style:--heat={shown / top}
					data-picked={picked === room.id || undefined}
					data-empty={!shown || undefined}
					aria-pressed={picked === room.id}
					aria-controls={controls}
					aria-label="{room.name}: {part.count
						? `${count(part.count, 'new thing')}, from ${count(part.people.length, 'person', 'people')}`
						: 'nothing new, but something to see'}"
					onclick={() => onpick(room.id)}
				>
					<span class="name display">{room.short ?? room.name}</span>
					{#if arrived.length}
						<span class="meta mono">{count(arrived.length, 'person', 'people')}</span>
					{/if}
					<span class="faces" aria-hidden="true">
						{#each arrived.slice(0, facesFor(room)) as by (by.id)}
							<span class="face"><Disc author={by} size={20} badge={false} /></span>
						{/each}
					</span>
					{#if shown}
						<span class="tag mono" aria-hidden="true">{shown > 999 ? '999+' : shown}</span>
					{/if}
				</button>
			{:else if room.keeps}
				<div class="tile quiet" style={place(room.cells)} style:--room={room.color}>
					<span class="name display">{room.short ?? room.name}</span>
					<span class="meta mono">Quiet</span>
				</div>
			{:else}
				<div
					class="tile elsewhere"
					style={place(room.cells)}
					style:--room={room.color}
					aria-hidden="true"
				>
					<span class="name display">{room.short ?? room.name}</span>
				</div>
			{/if}
		{/each}

		<button
			class="tile centre"
			type="button"
			style={place(FLOOR.centre)}
			data-picked={picked === 'you' || undefined}
			aria-pressed={picked === 'you'}
			aria-controls={controls}
			aria-label="For you: {forYou ? count(forYou, 'notification') : 'nothing'}"
			onclick={() => onpick('you')}
		>
			{#if me}<span class="me"><Disc author={me} size={26} badge={false} /></span>{/if}
			<span class="name display">For you</span>
			{#if forYou}<span class="tag mono" aria-hidden="true">{forYou}</span>{/if}
		</button>
	</div>
</div>

<style>
	/* The floor is drawn to the width it is given, in cells of a 35th of it (Home keeps half a cell clear all round). */
	.frame {
		container: away-floor / inline-size;
	}

	.floor {
		--fc: calc(100cqw / 35);
		position: relative;
		height: calc(var(--fc) * 21);
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-position: calc(var(--fc) * -0.5) calc(var(--fc) * -0.5);
		background-size: var(--fc) var(--fc);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.tile {
		position: absolute;
		top: calc(var(--fc) * var(--y));
		left: calc(var(--fc) * var(--x));
		width: calc(var(--fc) * var(--w));
		height: calc(var(--fc) * var(--h));
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1px;
		padding: clamp(3px, calc(var(--fc) * 0.38), 9px) clamp(4px, calc(var(--fc) * 0.45), 11px);
		margin: 0;
		font: inherit;
		text-align: left;
		color: var(--text-primary);
		border-radius: var(--radius-card);
		overflow: visible;
	}

	.name {
		max-width: 100%;
		overflow: hidden;
		font-size: clamp(8.5px, calc(var(--fc) * 0.92), 17px);
		line-height: 1.1;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.meta {
		font-size: clamp(8px, calc(var(--fc) * 0.66), 11.5px);
		line-height: 1.2;
		white-space: nowrap;
		color: var(--text-secondary);
	}

	/*
	 * A room where something was added: in its ink as on Home, deeper the
	 * busier it was, and it can be pressed.
	 */
	.live {
		--fill: color-mix(
			in srgb,
			var(--room) calc(var(--tile-mix) + var(--heat) * 26%),
			var(--bg-elevated)
		);
		background: var(--fill);
		border: 1.5px solid var(--room);
		cursor: pointer;
		transition:
			background var(--motion-quick) var(--ease-soft),
			box-shadow var(--motion-panel) var(--ease-soft),
			translate var(--motion-panel) var(--ease-soft);
	}

	/* Played back to before anything was added: the room waits, faint. */
	.live[data-empty] {
		--fill: var(--bg-elevated);
		border-color: color-mix(in srgb, var(--room) 40%, var(--tile-edge-base));
	}

	.live:hover {
		background: color-mix(in srgb, var(--room) 10%, var(--fill));
	}

	.tile[data-picked] {
		z-index: 1;
		outline: 2.5px solid var(--text-primary);
		outline-offset: 2px;
		box-shadow: var(--shadow-pop);
	}

	/* Counted, and nothing was added. */
	.quiet {
		background: var(--bg-elevated);
		border: 1.5px dashed color-mix(in srgb, var(--room) 45%, var(--tile-edge-base));
	}

	.quiet .name {
		color: var(--text-tertiary);
	}

	.quiet .meta {
		color: var(--text-tertiary);
	}

	/* Not counted here: there, so the floor is Home's, and no more. */
	.elsewhere {
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 6px,
			color-mix(in srgb, var(--room) 12%, transparent) 6px 7px
		);
		border: 1px solid color-mix(in srgb, var(--room) 25%, var(--tile-edge-base));
		opacity: 0.7;
	}

	.elsewhere .name {
		color: var(--text-tertiary);
		font-weight: 600;
	}

	/* The faces show where a room is big enough to hold a row of them under its name. */
	/* The faces overlap: the last one's overlap is given back, so it is not cut. */
	.faces {
		display: none;
		flex-wrap: wrap;
		height: 22px;
		padding: 1px 5px 0 1px;
		margin-top: auto;
		overflow: hidden;
	}

	.face {
		display: inline-flex;
		margin-right: -5px;
		border-radius: 50%;
		box-shadow: 0 0 0 1.5px var(--fill, var(--bg-elevated));
		animation: arrive var(--motion-panel) var(--ease-soft);
	}

	@container away-floor (min-width: 470px) {
		.live .faces {
			display: flex;
		}
	}

	/* How many were added: a tag on the top edge, as Home's count of what is new. */
	.tag {
		position: absolute;
		top: 0;
		right: clamp(4px, calc(var(--fc) * 0.5), 10px);
		padding: 0.12em 0.45em 0.15em;
		font-size: clamp(8.5px, calc(var(--fc) * 0.7), 12px);
		font-weight: 700;
		line-height: 1.2;
		color: var(--on-room);
		background: var(--room);
		border-radius: var(--radius-control);
		box-shadow: 0 0 0 2px var(--bg-primary);
		translate: 0 -50%;
		font-variant-numeric: tabular-nums;
		animation: arrive var(--motion-panel) var(--ease-soft);
	}

	/* The middle: the member, as Home's middle is the site's mark. */
	.centre {
		--room: var(--text-primary);
		--on-room: var(--bg-primary);
		align-items: center;
		justify-content: center;
		gap: 3px;
		text-align: center;
		background: var(--bg-elevated);
		border: 1.5px solid var(--border-strong);
		cursor: pointer;
	}

	.centre .name {
		color: var(--text-primary);
	}

	.centre .tag {
		right: 50%;
		translate: 50% -50%;
	}

	.me {
		display: inline-flex;
	}

	@container away-floor (max-width: 420px) {
		.me {
			display: none;
		}
	}

	@keyframes arrive {
		from {
			opacity: 0;
			scale: 0.6;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.face,
		.tag {
			animation: none;
		}
	}
</style>
