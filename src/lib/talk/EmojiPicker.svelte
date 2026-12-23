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
	import { findEmoji, GROUPS } from './emoji.ts';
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
	 * The box finds an emoji by its words (./emoji.ts), and takes any emoji
	 * typed or pasted into it. The arrow keys move through the emoji, and
	 * Enter or a press picks one. The emoji scroll under the box, fading
	 * where there are more (src/lib/ui/fades.ts).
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

	/** Emoji across, in a wide window: the arrow keys go by it. */
	const COLUMNS = 8;

	let sheet = $state<HTMLElement>();
	let grid = $state<HTMLElement>();
	let query = $state('');
	let top = $state<string[]>([]);
	/** The emoji the arrow keys are on, by its place in the whole list. */
	let active = $state(0);

	const q = $derived(query.trim().toLowerCase());

	const sections = $derived.by(() => {
		if (!q) {
			return [
				{ name: 'Used lately and favourites', list: top },
				...GROUPS.map((g) => ({
					name: g.name,
					list: g.emoji.map((e) => e.char)
				}))
			];
		}
		const typed = toEmoji(query);
		const found = findEmoji(q);
		return [{ name: 'Found', list: [...new Set([...(typed ? [typed] : []), ...found])] }];
	});
	const flat = $derived(sections.flatMap((s) => s.list));

	/** Where a place in the whole list is: which section, and where in it. */
	function locate(i: number): { s: number; k: number } {
		let s = 0;
		while (s < sections.length && i >= sections[s].list.length) i -= sections[s++].list.length;
		return { s, k: i };
	}
	function indexOf(s: number, k: number): number {
		return sections.slice(0, s).reduce((n, section) => n + section.list.length, 0) + k;
	}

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
			top = topRow(recentEmoji());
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

	/**
	 * Under the button or over it (./hang.ts). Over it, it is held by its
	 * foot, so that as a search leaves fewer emoji it shrinks toward the
	 * button, not away.
	 */
	function place(node: HTMLElement, { anchor, clearOf }: EmojiTarget) {
		// Measured at its full height, not as squeezed for the last place it was hung.
		node.style.removeProperty('--fits');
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
	 * Pressing an emoji in one that stays, or a gap between them, puts the
	 * focus in the search box, over what was looked for: letters typed next
	 * look for another, where out of a box they are the site's shortcuts. A tap leaves it where it was,
	 * since the box would bring a phone's keyboard up. A press on the grid
	 * itself is on its scrollbar.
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

	function ongridkey(event: KeyboardEvent) {
		// A letter typed on an emoji in one that stays looks for another as well: the focus moves as
		// the key goes down, so the letter lands in the box, and goes no further as a shortcut.
		const held = event.ctrlKey || event.metaKey || event.altKey;
		if (stay && !held && event.key.length === 1 && event.key !== ' ') {
			event.stopPropagation();
			toSearch();
			return;
		}
		const { s, k } = locate(active);
		const list = sections[s]?.list ?? [];
		let next: number | null = null;
		if (event.key === 'ArrowRight') next = active + 1;
		else if (event.key === 'ArrowLeft') next = active - 1;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = flat.length - 1;
		else if (event.key === 'ArrowDown') {
			if (k + COLUMNS < list.length) next = active + COLUMNS;
			else if (s + 1 < sections.length)
				next = indexOf(s + 1, Math.min(k % COLUMNS, sections[s + 1].list.length - 1));
			// The last row of a group that runs short: down goes to the end of it.
			else if (k + COLUMNS < Math.ceil(list.length / COLUMNS) * COLUMNS) next = flat.length - 1;
		} else if (event.key === 'ArrowUp') {
			if (k - COLUMNS >= 0) next = active - COLUMNS;
			else if (s > 0) {
				const above = sections[s - 1].list.length;
				const lastRow = Math.floor((above - 1) / COLUMNS) * COLUMNS;
				next = indexOf(s - 1, Math.min(lastRow + (k % COLUMNS), above - 1));
			} else {
				next = null;
				event.preventDefault();
				sheet?.querySelector<HTMLInputElement>('input')?.focus();
				return;
			}
		}
		if (next === null) return;
		event.preventDefault();
		focusAt(next);
	}

	function onsearchkey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			focusAt(0);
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
		oninput={() => (active = 0)}
		onkeydown={onsearchkey}
	/>
	<div
		class="grid"
		bind:this={grid}
		onkeydown={ongridkey}
		{onmousedown}
		role="presentation"
		{@attach fades}
	>
		{#if target}
			{#each sections as section, s (section.name)}
				{#if section.list.length}
					<section aria-label={section.name}>
						{#if sections.length > 1}<h3 class="small muted">{section.name}</h3>{/if}
						<div class="row">
							{#each section.list as emoji, k (emoji)}
								{const i = $derived(indexOf(s, k))}
								<button
									type="button"
									class="emoji"
									data-i={i}
									tabindex={i === active ? 0 : -1}
									aria-pressed={pressed?.(emoji)}
									onfocus={() => (active = i)}
									onclick={() => pick(emoji)}
								>
									{emoji}
								</button>
							{/each}
						</div>
					</section>
				{/if}
			{/each}
			{#if !flat.length}
				<p class="small muted none">
					No emoji goes by “{query.trim()}”. Typing or pasting one works too.
				</p>
			{/if}
		{/if}
	</div>
</div>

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
		max-height: min(380px, var(--fits, calc(100dvh - 16px)));
		margin: 0;
		padding: 10px 10px 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		overflow: hidden;
	}

	.picker:popover-open {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr);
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

	.find {
		width: 100%;
	}

	.grid {
		min-height: 0;
		padding-bottom: 10px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.grid section + section {
		margin-top: 8px;
	}

	h3 {
		margin: 0 2px 4px;
		font-size: 0.78rem;
		font-weight: 600;
	}

	.row {
		display: grid;
		grid-template-columns: repeat(8, 38px);
	}

	.emoji {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		padding: 0;
		font-size: 1.35rem;
		line-height: 1;
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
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
			max-height: min(60dvh, 440px);
			padding: 12px 12px 0;
			border-width: var(--edge) 0 0;
			border-radius: var(--radius-card) var(--radius-card) 0 0;
		}

		/* One that stays is as wide, but hung by its button, clear of the box its emoji go into. */
		.picker[data-stay] {
			inset: var(--top, auto) 0 var(--bottom, 0);
			max-height: min(60dvh, 440px, var(--fits, 100dvh));
			border-width: var(--edge) 0;
			border-radius: var(--radius-card);
		}

		.picker:popover-open {
			grid-template-rows: auto auto minmax(0, 1fr);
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

		.grid {
			padding-bottom: calc(12px + env(safe-area-inset-bottom));
		}

		.picker[data-stay] .grid {
			padding-bottom: 12px;
		}

		.row {
			grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
		}

		.emoji {
			width: 100%;
			height: 44px;
		}
	}
</style>
