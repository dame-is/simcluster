<script lang="ts">
	import { afterNavigate } from '$app/navigation';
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
	 * them that opens upward out of it. Each name says where its person is, and
	 * pressing it points them out among the rooms. Only a member is shown who
	 * is around, so only a member has this.
	 *
	 * The list is kept short. Past six others it shows five, and the rest as a
	 * pile of small discs that unfolds. Under it is how many in the cluster are
	 * active now (ActiveNow.svelte), which a wide window's button shows too
	 * (ActiveLine.svelte), and at the foot, you, folded into one row
	 * (src/lib/settings/PresenceFold.svelte). On a phone the floor is too big
	 * to see at once, so the list there is a sheet with the minimap at its head.
	 *
	 * A phone's dock has it too, on every page but Home (`dock`, drawn by
	 * src/lib/ui/Header.svelte): a room's page has no corner for it there, and
	 * without it nothing on the screen says anyone is in another room. In the
	 * dock the button is the dot and the number alone, in a box like the
	 * dock's other buttons, and the sheet says the rest: its heading says how
	 * many are around, and the page behind it is dimmed, as it is behind the
	 * dock's other sheets. There, pressing a name goes to where its person is.
	 *
	 * Until it is known who is around (`presence.known`), it says it is still
	 * looking, so someone arriving is not told they are alone just because the
	 * others have not been read yet.
	 */
	let {
		people,
		onperson,
		dock = false
	}: {
		people: Person[];
		onperson: (person: Person) => void;
		/** Drawn as one of a phone's dock's buttons. */
		dock?: boolean;
	} = $props();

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

	// The dock goes from page to page with its sheet, so the sheet is put away on the way. Home's goes with Home.
	afterNavigate(() => {
		if (list?.matches(':popover-open')) list.hidePopover();
	});
</script>

{#if dock}
	<!-- The dot and the number alone: the dock has no room for the word, which the sheet's heading says. -->
	<button
		class="btn around"
		data-dock
		data-size="small"
		type="button"
		popovertarget="{uid}-list"
		title="Who is around"
	>
		<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
		{#if presence.known}
			<span class="n mono"><Roll value={people.length} /></span>
			<span class="sr-only">around. See who, and where</span>
		{:else}
			<span class="sr-only">Looking for who is around</span>
		{/if}
	</button>
{:else}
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
{/if}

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
	data-dock={dock || undefined}
	popover
	style:--button-h={tall ? `${tall}px` : null}
	bind:this={list}
	ontoggle={(event) => {
		if (event.newState === 'closed') all = mine = false;
	}}
>
	<div class="head">
		{#if dock}
			<h3>
				<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
				{#if presence.known}<Roll value={people.length} /> around{:else}Looking around…{/if}
			</h3>
		{:else}
			<h3>Around now</h3>
		{/if}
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
	 * The first row is as tall as the minimap corner's, which has a count of
	 * what is new in it, so the two buttons are one height. Named as a button
	 * too, so that its padding holds over a small button's (src/app.css)
	 * whichever of the two rules the page meets last.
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
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	/*
	 * In a phone's dock: a box as tall as the dock's other buttons (--key and
	 * --key-gap are the dock's, src/lib/ui/Header.svelte), as wide as its
	 * number needs, and pressed over more than is drawn, as they are.
	 */
	.btn.around[data-dock] {
		position: relative;
		display: inline-flex;
		flex: none;
		grid-template: none;
		gap: 4px;
		min-width: var(--key, 34px);
		min-height: var(--key, 34px);
		padding: 0 7px;
		box-shadow: none;
	}

	.btn.around[data-dock]::after {
		position: absolute;
		inset: calc((var(--key, 34px) - 46px) / 2) calc(var(--key-gap, 4px) / -2);
		content: '';
	}

	/* Lit while its sheet is up, as a button that is on. */
	.btn.around[data-dock]:has(+ .who:popover-open) {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.n {
		font-size: calc(0.86rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1;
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
		display: flex;
		align-items: center;
		gap: 7px;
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

	.pile > :global(*) {
		margin-left: -6px;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--bg-elevated);
	}

	.alone {
		margin: 0;
		padding: 8px 8px 4px;
	}

	.cluster {
		flex: none;
		padding: 4px 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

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

		/* Up from the dock, the page behind is dimmed, as it is behind the dock's other sheets. */
		.who[data-dock]::backdrop {
			background: var(--veil);
			opacity: 0;
			transition:
				opacity var(--motion-quick) var(--ease-soft),
				overlay var(--motion-quick) allow-discrete,
				display var(--motion-quick) allow-discrete;
		}

		.who[data-dock]:popover-open::backdrop {
			opacity: 1;
		}

		@starting-style {
			.who[data-dock]:popover-open::backdrop {
				opacity: 0;
			}
		}
	}
</style>
