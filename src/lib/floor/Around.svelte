<script lang="ts">
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import PresenceFold from '#lib/settings/PresenceFold.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fold, moved, rise } from '#lib/ui/motion.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import ActiveLine from './ActiveLine.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import Minimap from './Minimap.svelte';

	/**
	 * Who is around, as a tool in the corner of Home: how many, and a list of
	 * them that opens upward out of it. Each name in the list says where its
	 * person is, and their status under it if they have one, and pressing
	 * one points them out among the rooms. Someone arriving rises into the
	 * list, and the others make room.
	 *
	 * In a wide window the button has a second line under how many are
	 * around: how many in the cluster are active on Bluesky now, and that
	 * count over the past day as a small line (ActiveLine.svelte). The list
	 * stands clear of the button however tall that makes it. A phone's button
	 * keeps to one line, over the dock.
	 *
	 * It is kept short. Past six others, the list shows five, and under them
	 * the rest as a pile of small discs with how many more, which unfolds
	 * into the rest of the list. Under the list, one line for how many in the
	 * cluster are active on Bluesky now, as the Map counts them, and the way
	 * there (ActiveNow.svelte). At the foot, you, folded into one row: where
	 * you are, your status, and whether you are shown, which unfolds into the
	 * way to change them (src/lib/settings/PresenceFold.svelte). You are not
	 * also in the list above. Put away, the list folds up again, so it opens
	 * short the next time.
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

	/** How many others the list shows before it folds the rest away. */
	const SOME = 5;

	const uid = $props.id();
	let list = $state<HTMLElement>();
	/** How tall the button is, with its second line or without, for the list to stand clear of. */
	let tall = $state(0);
	/** Whoever a name in the list is pointing out on the map. */
	let lit = $state<string | null>(null);
	/** Whether the rest of the list is unfolded, and you. Both fold again when the list is put away. */
	let all = $state(false);
	let mine = $state(false);

	const others = $derived(people.filter((person) => !person.you));
	/** Folding away just one more would save nothing. */
	const folds = $derived(others.length > SOME + 1);
	const first = $derived(folds ? others.slice(0, SOME) : others);
	const rest = $derived(folds ? others.slice(SOME) : []);
</script>

<button
	class="btn around"
	data-size="small"
	type="button"
	popovertarget="{uid}-list"
	bind:offsetHeight={tall}
>
	<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
	{#if presence.known}
		<span><Roll value={people.length} /> around</span>
	{:else}
		<span>Looking around…</span>
	{/if}
	<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d="m4 9.5 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
	{#if !display.phone}<ActiveLine />{/if}
</button>

{#snippet row(person: Person)}
	{const room = $derived(roomById(person.place))}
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
		<span class="where mono">
			{#if room}<i class="swatch" aria-hidden="true"></i>{/if}
			{room ? room.name : 'between rooms'}
		</span>
	</button>
{/snippet}

<div
	id="{uid}-list"
	class="who rise"
	popover
	style:--button-h={tall ? `${tall}px` : null}
	bind:this={list}
	ontoggle={(event) => {
		if (event.newState === 'closed') all = mine = false;
	}}
>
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
			{#each first as person, i (person.key)}
				<li animate:moved={{ i }} transition:rise>{@render row(person)}</li>
			{/each}
			{#if !presence.known}
				<li class="waiting">
					<i class="bone" data-shape="disc" style:--bone-s="26px" aria-hidden="true"></i>
					<i class="bone" style:--bone-w="7.5em" aria-hidden="true"></i>
					<span class="sr-only">Looking for who else is around</span>
				</li>
			{/if}
		</ul>
		{#if all && rest.length}
			<ul id="{uid}-rest" transition:fold>
				{#each rest as person, i (person.key)}
					<li animate:moved={{ i }} transition:rise>{@render row(person)}</li>
				{/each}
			</ul>
		{/if}
		{#if rest.length}
			<button
				class="more"
				type="button"
				aria-expanded={all}
				aria-controls="{uid}-rest"
				onclick={() => (all = !all)}
			>
				{#if !all}
					<span class="pile" aria-hidden="true" transition:fold={{ axis: 'x' }}>
						{#each rest.slice(0, 4) as person (person.key)}
							<Disc {person} size={20} badge={false} />
						{/each}
					</span>
				{/if}
				<span>{all ? 'Show fewer' : `${rest.length} more`}</span>
				<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
		{/if}
		{#if presence.known && !others.length}
			<p class="alone small muted">Nobody else is around right now.</p>
		{/if}
	</div>
	<div class="cluster">
		<ActiveNow onjump={() => list?.hidePopover()} />
	</div>
	<div class="you">
		<PresenceFold bind:open={mine} />
	</div>
</div>

<style>
	/*
	 * A grid, so that a second line can start under the words, clear of the
	 * dot (ActiveLine.svelte): the dot, the words, the chevron. The first row
	 * is as tall as the minimap corner's, which has a count of what is new in
	 * it, so the two buttons are one height. Named as a button too, so that
	 * its padding holds over a small button's (src/app.css) whichever of the
	 * two rules the page meets last.
	 */
	.btn.around {
		display: inline-grid;
		grid-template-columns: auto 1fr auto;
		grid-template-rows: 16px;
		align-content: center;
		gap: 4px 7px;
		min-height: 34px;
		padding: 8px 10px 7px;
		text-align: left;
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

	/* The list stands over the corner it came out of, clear of the button (the unrolling is `.rise`, in src/app.css). */
	.who {
		inset: auto var(--tool-edge) calc(var(--tool-edge) + var(--button-h, 34px) + 6px) auto;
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
		min-height: 36px;
		padding: 3px 8px;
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
		min-height: 36px;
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

	/* The rest of the list, folded: a pile of their discs and how many, level with the rows. */
	.more {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 34px;
		padding: 3px 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.more:hover {
			background: var(--bg-secondary);
		}
	}

	.more[aria-expanded='true'] .chevron {
		rotate: 180deg;
	}

	.pile {
		display: flex;
		padding-left: 6px;
	}

	/* Each disc over the one before, with a ring of the paper between them. */
	.pile > :global(*) {
		margin-left: -6px;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--bg-elevated);
	}

	.alone {
		margin: 0;
		padding: 8px 8px 4px;
	}

	/* The cluster at large: set off from who is here, and level with the rows above it. */
	.cluster {
		flex: none;
		padding: 4px 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	/* You, folded into a row: level with the rows above it too. */
	.you {
		flex: none;
		padding: 4px 8px 8px;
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
		/* A small button's sides on a phone (src/app.css), which the padding above would narrow. */
		.btn.around {
			min-height: 40px;
			padding-inline: 12px;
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
			min-height: 46px;
		}

		.more {
			min-height: 44px;
		}
	}
</style>
