<script lang="ts" module>
	/**
	 * What an emoji picker is open for: the button it hangs from, and what to
	 * call what it picks for. For emoji that go into a box beside the button,
	 * also the box, for it to hang `clearOf`, and what gets the focus `back`
	 * once it is put away, if not the button.
	 */
	export type EmojiTarget = {
		anchor: HTMLElement;
		what: string;
		clearOf?: HTMLElement;
		back?: HTMLElement;
	};
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { fades } from '#lib/ui/fades.ts';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { findEmoji, GROUPS, type Group, type GroupId } from './emoji.ts';
	import { loadEmoji } from './emojiLoad.ts';
	import GroupIcon from './GroupIcon.svelte';
	import { hang } from './hang.ts';
	import { recentEmoji, topRow } from './reacting.svelte.ts';
	import { toEmoji } from './reactions.ts';

	/**
	 * An emoji picker, open while it has a `target`: it hangs under that
	 * button, or over it where there is no room under it. On a phone it comes
	 * up from the foot of the screen as a sheet. The reactions have one for
	 * the whole site (./ReactionPicker.svelte); a status has its own
	 * (src/lib/settings/StatusChoice.svelte), inside whatever holds it, so
	 * that opening it does not put that away; and the chat's box has one
	 * (./EmojiButton.svelte).
	 *
	 * A pick puts it away, unless it is to `stay`: then one emoji can be
	 * picked after another, until a press outside it or Escape. One that
	 * stays hangs by its button on a phone too, not from the foot of the
	 * screen, so that what the emoji go into can be seen.
	 *
	 * It has every emoji this browser can show, fetched the first time one
	 * opens (./emojiLoad.ts), under the few used last. The box finds an emoji
	 * by its words (./emoji.ts), and takes any emoji typed or pasted into it.
	 * The strip under the box goes to a group, and lights the one in view.
	 * The arrow keys move through the emoji, and Enter or a press picks one.
	 * The emoji scroll under the strip, fading where there are more
	 * (src/lib/ui/fades.ts).
	 */
	let {
		id,
		title,
		target,
		stay = false,
		pressed,
		onpick,
		onclose
	}: {
		/** Unique on the page. */
		id: string;
		/** Its heading, on a phone: "React". */
		title: string;
		target: EmojiTarget | null;
		/** Whether it stays open after a pick, for another. */
		stay?: boolean;
		/** Whether an emoji is on already, where picking one puts it on or takes it off. */
		pressed?: (emoji: string) => boolean;
		/** An emoji was picked; it is put away after, unless it is to `stay`. */
		onpick: (emoji: string) => void;
		/** It was put away, by a pick, a press outside it or Escape. */
		onclose: () => void;
	} = $props();

	/** What the strip goes to: the ones used last, at the top, and each group. */
	type Stop = GroupId | 'lately';
	const STOPS: readonly { id: Stop; name: string }[] = [
		{ id: 'lately', name: 'Used lately and favourites' },
		...GROUPS
	];

	/** Some of the emoji under a heading. `start` is where its first is in the whole list. */
	type Section = { id: Stop | 'found'; name: string; list: string[]; start: number };

	let sheet = $state<HTMLElement>();
	let grid = $state<HTMLElement>();
	let query = $state('');
	/** The ones used last, read when it opens, and the usual few. */
	let top = $state(topRow([]));
	/** Every emoji there is to offer, once it is here. */
	let groups = $state.raw<Group[] | null>(null);
	let failed = $state(false);
	/** The emoji the arrow keys are on, by its place in the whole list. */
	let active = $state(0);
	/** Emoji across, which the arrow keys go by. */
	let columns = $state(8);
	/** The part of the list in view. */
	let here = $state<Stop>('lately');

	const q = $derived(query.trim().toLowerCase());

	const sections = $derived.by((): Section[] => {
		const parts: Omit<Section, 'start'>[] = [];
		if (q) {
			const typed = toEmoji(query);
			const found = groups ? findEmoji(groups, q) : [];
			parts.push({
				id: 'found',
				name: 'Found',
				list: [...new Set([...(typed ? [typed] : []), ...found])]
			});
		} else {
			parts.push({ ...STOPS[0], list: top });
			for (const { id, name, emoji } of groups ?? [])
				parts.push({ id, name, list: emoji.map((e) => e.char) });
		}
		let start = 0;
		return parts.map((part) => {
			const section = { ...part, start };
			start += part.list.length;
			return section;
		});
	});
	const flat = $derived(sections.flatMap((s) => s.list));

	// Opened for something: start afresh, hang it by the button, and put the focus in it.
	$effect(() => {
		const t = target;
		const node = sheet;
		if (!node) return;
		if (!t) {
			if (node.matches(':popover-open')) node.hidePopover();
			return;
		}
		untrack(() => {
			query = '';
			active = 0;
			here = 'lately';
			top = topRow(recentEmoji());
			void fetchGroups();
			if (!node.matches(':popover-open')) node.showPopover();
			// Once the row of recent ones is drawn, so it is measured and focused as it now is.
			void tick().then(() => {
				if (target !== t) return;
				place(node, t);
				// A finger gets the emoji, not a keyboard sliding up over them.
				const touch = matchMedia('(hover: none)').matches;
				if (touch) focusAt(0, false);
				else node.querySelector<HTMLInputElement>('input')?.focus();
			});
		});
	});

	async function fetchGroups() {
		if (groups) return;
		failed = false;
		try {
			groups = await loadEmoji();
		} catch (e) {
			console.warn('Loading the emoji', e);
			failed = true;
		}
	}

	// One that stays keeps to its button, and clear of the box, as they move: the box grows as emoji
	// go into it, and is pushed up by the line under it that says a message is too long, which only
	// what is round them both grows with. On a phone a keyboard moves the page, coming and going
	// (src/lib/ui/settle.ts), and what is in sight of it.
	$effect(() => {
		const t = target;
		const node = sheet;
		if (!stay || !t || !node) return;
		const again = () => place(node, t);
		const view = window.visualViewport;
		const grown = new ResizeObserver(again);
		if (t.clearOf) grown.observe(t.clearOf.parentElement ?? t.clearOf);
		view?.addEventListener('resize', again);
		view?.addEventListener('scroll', again);
		window.addEventListener('scroll', again, { passive: true });
		return () => {
			grown.disconnect();
			view?.removeEventListener('resize', again);
			view?.removeEventListener('scroll', again);
			window.removeEventListener('scroll', again);
		};
	});

	/** Shorter than this, the picker goes without its strip, which would leave the emoji hardly a row. */
	const STRIP_FROM = 230;

	/**
	 * Under the button or over it (./hang.ts). Over it, it is held by its
	 * foot, so that as a search leaves fewer emoji it shrinks toward the
	 * button, not away.
	 */
	function place(node: HTMLElement, { anchor, clearOf }: EmojiTarget) {
		// Measured at its full height, not as squeezed for the last place it was hung.
		node.style.removeProperty('--fits');
		node.style.removeProperty('--strip');
		const view = window.visualViewport;
		const at = hang({
			button: anchor.getBoundingClientRect(),
			clearOf: clearOf?.getBoundingClientRect(),
			size: { width: node.offsetWidth, height: node.offsetHeight },
			seen: {
				top: view?.offsetTop ?? 0,
				width: view?.width ?? innerWidth,
				height: view?.height ?? innerHeight
			},
			windowHeight: innerHeight,
			least: stay ? 120 : 160
		});
		node.style.setProperty('--x', `${at.x}px`);
		node.style.setProperty('--top', at.top === null ? 'auto' : `${at.top}px`);
		node.style.setProperty('--bottom', at.bottom === null ? 'auto' : `${at.bottom}px`);
		node.style.setProperty('--fits', `${at.fits}px`);
		if (at.fits < STRIP_FROM) node.style.setProperty('--strip', 'none');
	}

	function focusAt(i: number, scroll = true) {
		if (!flat.length) return;
		active = Math.max(0, Math.min(flat.length - 1, i));
		const button = grid?.querySelector<HTMLButtonElement>(`[data-i="${active}"]`);
		button?.focus({ preventScroll: !scroll });
	}

	function giveBack(t: EmojiTarget) {
		// Put away by dragging over some words on the page: the focus in a box would lose what was selected.
		if (t.back && document.activeElement === document.body && getSelection()?.isCollapsed === false)
			return;
		(t.back ?? t.anchor).focus({ preventScroll: true });
	}

	function pick(emoji: string) {
		const t = target;
		if (!t) return;
		onpick(emoji);
		if (stay) return;
		onclose();
		giveBack(t);
	}

	/**
	 * Pressing an emoji in one that stays, a gap between them or a group in
	 * the strip puts the focus in the search box, over what was looked for:
	 * letters typed next look for another, where out of a box they are the
	 * site's shortcuts. A tap leaves it where it was, since the box would
	 * bring a phone's keyboard up. A press on the grid itself is on its
	 * scrollbar.
	 */
	function onmousedown(event: MouseEvent) {
		if (!stay || event.target === event.currentTarget) return;
		event.preventDefault();
		if (matchMedia('(hover: hover)').matches) toSearch();
	}

	/** To the search box, over what was looked for, so that what is typed next takes its place. */
	function toSearch() {
		const search = sheet?.querySelector<HTMLInputElement>('input');
		search?.focus({ preventScroll: true });
		search?.select();
	}

	/** How many emoji go across: as many as fit, which the stylesheet settles by the same sum. */
	function across(node: HTMLElement) {
		const count = () => {
			const cell = parseFloat(getComputedStyle(node).getPropertyValue('--cell'));
			columns = Math.max(1, Math.floor(node.clientWidth / cell));
		};
		const sized = new ResizeObserver(count);
		sized.observe(node);
		return () => sized.disconnect();
	}

	/** How far a part of the list starts below the edge of the box, clear of the fade there. */
	function below(node: HTMLElement, part: Element): number {
		const clear = parseFloat(getComputedStyle(node).scrollPaddingTop) || 0;
		return part.getBoundingClientRect().top - node.getBoundingClientRect().top - clear;
	}

	/** Bring a part of the list to the top. The arrow keys and Tab go on from its first emoji. */
	async function goTo(id: Stop) {
		query = '';
		await tick();
		const part = grid?.querySelector(`[data-part="${id}"]`);
		const section = sections.find((s) => s.id === id);
		if (!grid || !part || !section) return;
		active = section.start;
		grid.scrollTop += below(grid, part);
		here = id;
	}

	/** Which part of the list has reached the top, as it scrolls. */
	function look() {
		if (!grid || q) return;
		let at: Stop = 'lately';
		for (const part of grid.querySelectorAll<HTMLElement>('[data-part]')) {
			if (below(grid, part) > 1) break;
			at = part.dataset.part as Stop;
		}
		here = at;
	}

	/**
	 * A letter typed on an emoji or a group in one that stays looks for
	 * another as well: the focus moves as the key goes down, so the letter
	 * lands in the box, and goes no further as a shortcut.
	 */
	function typesAhead(event: KeyboardEvent): boolean {
		const held = event.ctrlKey || event.metaKey || event.altKey;
		if (!stay || held || event.key.length !== 1 || event.key === ' ') return false;
		event.stopPropagation();
		toSearch();
		return true;
	}

	function onstripkey(event: KeyboardEvent) {
		if (typesAhead(event)) return;
		const strip = event.currentTarget as HTMLElement;
		const at = STOPS.findIndex((stop) => stop.id === here);
		let next: number;
		if (event.key === 'ArrowRight') next = Math.min(at + 1, STOPS.length - 1);
		else if (event.key === 'ArrowLeft') next = Math.max(at - 1, 0);
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = STOPS.length - 1;
		else if (event.key === 'ArrowDown') {
			event.preventDefault();
			focusAt(active);
			return;
		} else return;
		event.preventDefault();
		const button = strip.querySelectorAll('button')[next];
		if (button.disabled) return;
		button.focus();
		void goTo(STOPS[next].id);
	}

	function ongridkey(event: KeyboardEvent) {
		if (typesAhead(event)) return;
		const s = sections.findLastIndex((section) => section.start <= active && section.list.length);
		if (s < 0) return;
		const { list, start } = sections[s];
		const k = active - start;
		let next: number | null = null;
		if (event.key === 'ArrowRight') next = active + 1;
		else if (event.key === 'ArrowLeft') next = active - 1;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = flat.length - 1;
		else if (event.key === 'ArrowDown') {
			const under = sections[s + 1];
			if (k + columns < list.length) next = active + columns;
			else if (under) next = under.start + Math.min(k % columns, under.list.length - 1);
			// The last row of a group that runs short: down goes to the end of it.
			else if (k + columns < Math.ceil(list.length / columns) * columns) next = flat.length - 1;
		} else if (event.key === 'ArrowUp') {
			const over = sections[s - 1];
			if (k - columns >= 0) next = active - columns;
			else if (over) {
				const lastRow = Math.floor((over.list.length - 1) / columns) * columns;
				next = over.start + Math.min(lastRow + (k % columns), over.list.length - 1);
			} else {
				event.preventDefault();
				sheet?.querySelector<HTMLInputElement>('input')?.focus();
				return;
			}
		}
		if (next === null) return;
		event.preventDefault();
		focusAt(next);
	}

	/** What was typed changed what is listed: start from the first of it. */
	function fromTheTop() {
		active = 0;
		here = 'lately';
		if (grid) grid.scrollTop = 0;
	}

	function onsearchkey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			// The first of what was found, or of the group the strip went to.
			focusAt(active);
		} else if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			if (!flat[0]) return;
			pick(flat[0]);
			// Still open: what is typed next looks for another, and Enter alone picks the same again.
			if (stay) (event.currentTarget as HTMLInputElement).select();
		}
	}
</script>

<div
	{id}
	class="picker"
	data-stay={stay || undefined}
	popover
	role="dialog"
	aria-labelledby="{id}-title"
	bind:this={sheet}
	ontoggle={(event) => {
		if ((event as ToggleEvent).newState !== 'closed') return;
		const t = target;
		if (t) onclose();
		// Put away by Escape: the focus goes back to where it came from. The browser may have given
		// it to the button already.
		const at = document.activeElement;
		const lost = at === document.body || at === t?.anchor || sheet?.contains(at);
		if (t && lost) giveBack(t);
	}}
>
	<div class="head">
		<h2 id="{id}-title" class="title">
			{title}<span class="sr-only"> {target?.what ?? ''}</span>
		</h2>
		<SheetClose target={id} />
	</div>
	<label class="sr-only" for="{id}-find">Find an emoji, or type one</label>
	<input
		id="{id}-find"
		class="field find"
		type="search"
		autocomplete="off"
		spellcheck="false"
		placeholder="Find an emoji, or type one"
		bind:value={query}
		oninput={fromTheTop}
		onkeydown={onsearchkey}
	/>
	<div
		class="strip"
		role="toolbar"
		aria-label="Groups"
		tabindex="-1"
		onkeydown={onstripkey}
		{onmousedown}
	>
		{#each STOPS as stop (stop.id)}
			<button
				type="button"
				title={stop.name}
				aria-label={stop.name}
				aria-current={!q && stop.id === here ? 'true' : undefined}
				tabindex={stop.id === here ? 0 : -1}
				disabled={!groups && stop.id !== 'lately'}
				onclick={() => goTo(stop.id)}
			>
				<GroupIcon id={stop.id} />
			</button>
		{/each}
	</div>
	<div
		class="grid"
		bind:this={grid}
		onkeydown={ongridkey}
		onfocusin={(event) => {
			const at = (event.target as HTMLElement).dataset.i;
			if (at) active = Number(at);
		}}
		onscroll={look}
		{onmousedown}
		role="presentation"
		{@attach fades}
		{@attach across}
	>
		{#if target}
			{#if !q}{@render part(sections[0])}{/if}
			<Skeleton ready={!!groups || failed} label="Fetching the rest of the emoji…">
				{#snippet bones()}
					<div class="part">
						<p class="name"><span class="bone" style:--bone-w="9em"></span></p>
						<div class="row">
							{#each { length: 48 }, i (i)}
								<span class="emoji"><span class="bone" data-shape="disc"></span></span>
							{/each}
						</div>
					</div>
				{/snippet}
				{#each q ? sections : sections.slice(1) as section (section.id)}
					{@render part(section)}
				{/each}
				{#if failed}
					<p class="small muted none">
						The rest of the emoji couldn’t be loaded. Typing or pasting one still works.
					</p>
				{:else if !flat.length}
					<p class="small muted none">
						No emoji goes by “{query.trim()}”. Typing or pasting one works too.
					</p>
				{/if}
			</Skeleton>
		{/if}
	</div>
</div>

{#snippet part(section: Section)}
	{#if section.list.length}
		<section
			class="part"
			aria-label={section.name}
			data-part={section.id}
			style:--rows={Math.ceil(section.list.length / columns)}
		>
			{#if section.id !== 'found'}<h3 class="name small muted">{section.name}</h3>{/if}
			<div class="row">
				{#each section.list as emoji, k (emoji)}
					<button
						type="button"
						class="emoji"
						data-i={section.start + k}
						tabindex={section.start + k === active ? 0 : -1}
						aria-pressed={pressed?.(emoji)}
						onclick={() => pick(emoji)}
					>
						{emoji}
					</button>
				{/each}
			</div>
		</section>
	{/if}
{/snippet}

<style>
	/*
	 * Hung from its button: where, and how tall it can be there (--fits), place()
	 * works out. That is not called --room, which is a room's colour (./Channel.svelte).
	 */
	.picker {
		position: fixed;
		inset: auto;
		top: var(--top, 50%);
		bottom: var(--bottom, auto);
		left: var(--x, 50%);
		width: min(330px, calc(100vw - 16px));
		max-height: min(420px, var(--fits, calc(100dvh - 16px)));
		margin: 0;
		padding: 10px 10px 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		overflow: hidden;
		/* The room each emoji has, across and down. */
		--cell: 38px;
	}

	.picker:popover-open {
		display: flex;
		flex-direction: column;
		gap: 8px;
		animation: picker-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes picker-open {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
	}

	.head {
		display: none;
	}

	.find,
	.strip {
		flex: none;
	}

	/* The groups. A line under the strip parts it from the emoji, and the group in view stands on it. */
	.strip {
		display: var(--strip, grid);
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		border-bottom: var(--edge) solid var(--border-medium);
	}

	.strip button {
		display: grid;
		place-items: center;
		height: 32px;
		padding: 0;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: 2px solid transparent;
		border-radius: var(--radius-control) var(--radius-control) 0 0;
	}

	.strip button:focus-visible {
		outline-offset: -2px;
	}

	.strip button:hover:not(:disabled, [aria-current]) {
		color: var(--text-primary);
		background: var(--bg-tertiary);
	}

	.strip button[aria-current] {
		color: var(--text-accent);
		border-bottom-color: currentColor;
	}

	.strip button:disabled {
		cursor: default;
		opacity: 0.5;
	}

	.grid {
		flex: 0 1 auto;
		min-height: 0;
		padding-bottom: 10px;
		overflow-y: auto;
		overscroll-behavior: contain;
		/* Less than most boxes have, since a low window leaves this one short. */
		--fade-size: 24px;
	}

	/*
	 * There are nearly two thousand of these, so the browser draws only the
	 * parts in view. It is told how tall each of the others is, which is known
	 * from how many rows it has, so that going to a group lands on it.
	 */
	.part {
		--head: 24px;
		padding-bottom: 8px;
		content-visibility: auto;
		contain-intrinsic-block-size: calc(var(--head) + var(--rows, 6) * var(--cell));
	}

	.name {
		height: var(--head);
		margin: 0 2px;
		font-size: 0.78rem;
		font-weight: 600;
		line-height: 20px;
	}

	.row {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(var(--cell), 1fr));
	}

	.emoji {
		display: grid;
		place-items: center;
		width: 100%;
		height: var(--cell);
		padding: 0;
		font-size: 1.35rem;
		line-height: 1;
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	span.emoji {
		--bone-s: 24px;
		cursor: default;
	}

	.emoji:hover,
	.emoji:focus-visible {
		background: var(--bg-tertiary);
	}

	/* One you have on already (pressing it takes it off), or the one a status has. */
	.emoji[aria-pressed='true'] {
		background: color-mix(in srgb, var(--text-accent) 14%, transparent);
		border-color: var(--text-accent);
	}

	.none {
		padding: 8px 4px;
	}

	@media (prefers-reduced-motion: reduce) {
		.picker:popover-open {
			animation: none;
		}
	}

	/* On a phone, a sheet up from the foot of the screen, the width of it. */
	@media (max-width: 760px) {
		.picker {
			inset: auto 0 0;
			width: auto;
			max-height: min(64dvh, 480px);
			padding: 12px 12px 0;
			border-width: var(--edge) 0 0;
			border-radius: var(--radius-card) var(--radius-card) 0 0;
			--cell: 44px;
		}

		/* One that stays is as wide, but hung by its button, clear of the box its emoji go into. */
		.picker[data-stay] {
			inset: var(--top, auto) 0 var(--bottom, 0);
			max-height: min(60dvh, 440px, var(--fits, 100dvh));
			border-width: var(--edge) 0;
			border-radius: var(--radius-card);
		}

		.head {
			display: flex;
			align-items: center;
			justify-content: space-between;
		}

		.title {
			margin: 0;
			font-size: 1rem;
		}

		.strip button {
			height: 40px;
		}

		.grid {
			padding-bottom: calc(12px + env(safe-area-inset-bottom));
		}

		.picker[data-stay] .grid {
			padding-bottom: 12px;
		}
	}
</style>
