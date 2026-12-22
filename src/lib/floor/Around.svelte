<script lang="ts">
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import PresenceFold from '#lib/settings/PresenceFold.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import ActiveLine from './ActiveLine.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import AroundRows from './AroundRows.svelte';

	/**
	 * Who is around, as a tool in the corner of Home: how many, and in a wide
	 * window a list of them that opens upward out of it (AroundRows.svelte).
	 * Each name says where its person is, and pressing it points them out
	 * among the rooms. Under the list is how many in the cluster are active
	 * now (ActiveNow.svelte), which the button shows too (ActiveLine.svelte),
	 * and at the foot, you, folded into one row
	 * (src/lib/settings/PresenceFold.svelte). Only a member is shown who is
	 * around, so only a member has this.
	 *
	 * On a phone it has no list of its own. The dock's sheet is headed by the
	 * minimap and everyone who is around (Whereabouts.svelte, in
	 * src/lib/ui/Header.svelte), and this button opens that sheet, as the name
	 * of where you are does: two sheets with the same people in them, one
	 * from the corner and one from the dock, told nobody anything more.
	 *
	 * A phone's dock has the button too, on every page but Home (`dock`, drawn
	 * by Header.svelte): a room's page has no corner for it there, and without
	 * it nothing on the screen says anyone is in another room. In the dock it
	 * is the dot and the number alone, in a box like the dock's other buttons,
	 * lit while the sheet is up (`open`), and the sheet says the rest.
	 *
	 * Until it is known who is around (`presence.known`), it says it is still
	 * looking, so someone arriving is not told they are alone just because the
	 * others have not been read yet.
	 */
	let {
		people,
		onperson,
		dock = false,
		open = false
	}: {
		people: Person[];
		/** What pressing a name in the list does. A phone has no list here, so nothing there calls it. */
		onperson?: (person: Person) => void;
		/** Drawn as one of a phone's dock's buttons. */
		dock?: boolean;
		/** In the dock: whether the sheet it opens is up. */
		open?: boolean;
	} = $props();

	/** The dock's sheet, which is in the page wherever this is (its id is set in src/lib/ui/Header.svelte). */
	const SHEET = 'site-go';

	const uid = $props.id();
	let list = $state<HTMLElement>();
	/** How tall the button is, with its second line or without, for the list to stand clear of. */
	let tall = $state(0);
	/** Whether the rest of the list is unfolded, and you. Both fold again when the list is put away. */
	let all = $state(false);
	let mine = $state(false);
</script>

{#if dock}
	<!-- The dot and the number alone: the dock has no room for the word, which the sheet's heading says. -->
	<button
		class="btn around"
		data-dock
		data-open={open || undefined}
		data-size="small"
		type="button"
		popovertarget={SHEET}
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
		popovertarget={display.phone ? SHEET : `${uid}-list`}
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

{#if !dock && !display.phone}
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
		<h3>Around now</h3>
		<div class="rise-body" {@attach fades}>
			<AroundRows
				{people}
				onperson={(person) => {
					list?.hidePopover();
					onperson?.(person);
				}}
				bind:all
			/>
		</div>
		<div class="cluster">
			<ActiveNow onjump={() => list?.hidePopover()} />
		</div>
		<div class="you">
			<PresenceFold bind:open={mine} />
		</div>
	</div>
{/if}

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
	.btn.around[data-open] {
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

	h3 {
		margin: 0 16px 6px;
	}

	.rise-body {
		padding: 0 8px 8px;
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

	@media (max-width: 760px) {
		/* A small button's sides on a phone (src/app.css), which the padding above would narrow. */
		.btn.around {
			min-height: 40px;
			padding-inline: 12px;
			box-shadow: var(--shadow-pop);
		}
	}
</style>
