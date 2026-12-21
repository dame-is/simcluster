<script lang="ts">
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import Minimap from './Minimap.svelte';

	/**
	 * Who is around, as a tool in the corner of Home: how many, and a list of
	 * them that opens upward out of it. Each name in the list says where its
	 * person is, and their status under it if they have one, and pressing
	 * one points them out among the rooms. Under the list, how many in the
	 * cluster are active on Bluesky now, as the Map counts them, and the way
	 * there (ActiveNow.svelte); then your status and who sees where you are.
	 *
	 * On a phone the floor is too big to see at once, so the list there comes
	 * up from the dock as a sheet with the minimap at its head: everyone at a
	 * glance, and a room or a disc on it to go straight there.
	 *
	 * Only a member is shown who is around, so only a member has this.
	 *
	 * Until it is known who is around (`presence.known`), it says it is still
	 * looking instead of how many, and the list has a bone where whoever else
	 * is found will be: so someone arriving is not told they are alone just
	 * because the others have not been read yet.
	 */
	let { people, onperson }: { people: Person[]; onperson: (person: Person) => void } = $props();

	const uid = $props.id();
	let list = $state<HTMLElement>();
	/** Whoever a name in the list is pointing out on the map. */
	let lit = $state<string | null>(null);
</script>

<button class="btn around" data-size="small" type="button" popovertarget="{uid}-list">
	<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
	{#if presence.known}
		<span><Roll value={people.length} /> around</span>
	{:else}
		<span>Looking around…</span>
	{/if}
	<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d="m4 9.5 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
</button>

<div id="{uid}-list" class="who rise" popover bind:this={list}>
	<div class="head">
		<h3>Around now</h3>
		<SheetClose target="{uid}-list" />
	</div>
	<div class="rise-body" {@attach fades}>
		{#if display.phone}
			<div class="map">
				<Minimap {people} here={presence.place} {lit} onjump={() => list?.hidePopover()} />
			</div>
		{/if}
		<ul>
			{#each people as person (person.key)}
				{const room = $derived(roomById(person.place))}
				<li>
					<button
						class="row"
						type="button"
						style:--room={room?.color}
						onclick={() => {
							list?.hidePopover();
							onperson(person);
						}}
						onpointerenter={() => (lit = person.key)}
						onpointerleave={() => (lit = null)}
						onfocus={() => (lit = person.key)}
						onblur={() => (lit = null)}
					>
						<Disc {person} size={26} badge={false} />
						<PersonName {person} />
						{#if person.you}<span class="pill">you</span>{/if}
						<span class="where mono">
							{#if room}<i class="swatch" aria-hidden="true"></i>{/if}
							{room ? room.name : 'between rooms'}
						</span>
					</button>
				</li>
			{/each}
			{#if !presence.known}
				<li class="waiting">
					<i class="bone" data-shape="disc" style:--bone-s="26px" aria-hidden="true"></i>
					<i class="bone" style:--bone-w="7.5em" aria-hidden="true"></i>
					<span class="sr-only">Looking for who else is around</span>
				</li>
			{/if}
		</ul>
	</div>
	<div class="cluster">
		<ActiveNow onjump={() => list?.hidePopover()} />
	</div>
	<div class="mine">
		<PresenceChoice />
	</div>
</div>

<style>
	.around {
		gap: 7px;
		min-height: 34px;
		box-shadow: var(--shadow-tool);
	}

	.live {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.chevron {
		margin: 0 -2px;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.around:has(+ .who:popover-open) .chevron {
		rotate: 180deg;
	}

	/* The list stands over the corner it came out of (the unrolling is `.rise`, in src/app.css). */
	.who {
		inset: auto var(--tool-edge) calc(var(--tool-edge) + 40px) auto;
		width: min(300px, calc(100vw - 2 * var(--tool-edge)));
		max-height: min(60dvh, 480px);
		padding: 10px 0 0;
		border-radius: var(--radius-card);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin: 0 16px 6px;
	}

	.head h3 {
		margin: 0;
	}

	.rise-body {
		padding: 0 8px 8px;
	}

	.map {
		padding: 2px 8px 10px;
	}

	ul {
		display: grid;
		gap: 1px;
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
		background: var(--bg-secondary);
	}

	/* Where whoever else is around will be, once it is known. */
	.waiting {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 40px;
		padding: 4px 8px;
	}

	.where {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 5px;
		margin-left: auto;
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* The cluster at large: set off from who is here, and level with the rows above it. */
	.cluster {
		flex: none;
		padding: 6px 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.mine {
		flex: none;
		padding: 12px 16px 16px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.swatch {
		width: 8px;
		height: 8px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}

	/* A phone: a sheet up from the dock, the width of it, as the site's other sheets are. */
	@media (max-width: 760px) {
		.around {
			min-height: 40px;
			box-shadow: var(--shadow-pop);
		}

		.who {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			padding-top: 14px;
			border-radius: var(--radius-dock);
		}

		.row,
		.waiting {
			min-height: 48px;
		}
	}
</style>
