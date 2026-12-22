<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count as counted } from '#lib/data/text.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import { overBy } from './length.ts';
	import { complete, suggestMembers, typingAt, type Mentionable } from './mentions.ts';
	import { people } from './people.svelte.ts';
	import { completePlace, placingAt, suggestPlaces, type Linkable } from './places.ts';

	/**
	 * A box to write a line of chat, a reply or a comment in. Typing @ lists
	 * members to mention (./mentions.ts), people already in the thread (or the
	 * chat) first. With `summons`, as in the chat, @@ lists members to call
	 * there instead (./summons.ts). Typing # lists places to link to
	 * (./places.ts).
	 *
	 * Up and down choose, Enter or Tab puts the handle or the address in,
	 * Escape puts the list away. Ctrl or ⌘ and Enter sends the form, and so
	 * does Enter alone with `enterSends`; Escape with no list open calls
	 * `oncancel`, if there is one.
	 *
	 * The list hangs under the line being written, found by a hidden copy of
	 * the text set the same way as the box, or over it where there is no
	 * room under it.
	 *
	 * With `limit`, words that are too long stay whole and a line under the
	 * box says by how much (./length.ts). The form is not to send them.
	 */
	let {
		id,
		value = $bindable(''),
		field = $bindable(),
		rows = 4,
		maxlength = 4000,
		limit,
		limitBytes,
		required = false,
		focus = false,
		first = [],
		summons = false,
		firstCalled = [],
		note,
		enterSends = false,
		enterkeyhint,
		placeholder,
		oncancel
	}: {
		id: string;
		value?: string;
		/** The box itself, for whatever wants to move it or mark it. */
		field?: HTMLTextAreaElement;
		rows?: number;
		/** Where the box stops taking more, for one without a `limit`. */
		maxlength?: number;
		/** How long what is written can be, in characters. */
		limit?: number;
		/** And in bytes, where that is less than a reply can be. */
		limitBytes?: number;
		required?: boolean;
		/** Put the caret in it as soon as it is drawn. */
		focus?: boolean;
		/** Who to list first: the DIDs of the people in the thread. */
		first?: readonly string[];
		/** Take @@ as a call to the chat. */
		summons?: boolean;
		/** Who to list first after @@: the DIDs of the people to call. */
		firstCalled?: readonly string[];
		/** A few words after someone in the list ("in the Arcade"), or nothing. */
		note?: (person: Mentionable, summon: boolean) => string | null | undefined;
		/** Enter sends; Shift and Enter starts a new line. */
		enterSends?: boolean;
		enterkeyhint?: 'send' | 'enter';
		placeholder?: string;
		oncancel?: () => void;
	} = $props();

	let mark = $state<HTMLElement>();
	let caret = $state(0);
	let focused = $state(false);
	let active = $state(0);
	/** Where the list was put away with Escape: it stays away until another mention is started. */
	let shutAt = $state(-1);
	let listAt = $state({ top: 0, left: 0 });
	let listHeight = $state(0);
	let width = $state(0);
	/** Counts the box's scrolls, so the list follows the line it hangs from. */
	let scrolled = $state(0);
	const over = $derived(limit === undefined ? 0 : overBy(value, limit, limitBytes));

	const partial = $derived(focused ? typingAt(value, caret, summons) : null);
	/** A link to a place being typed after #, where no mention is. */
	const placing = $derived(focused && !partial ? placingAt(value, caret) : null);
	// Nobody hidden from the member is offered: a block either way, or a mute they chose to hide.
	const options = $derived<Mentionable[]>(
		partial
			? suggestMembers(
					people.all.filter((person) => !hidden.why(person.did)),
					partial.query,
					{
						first: partial.summon ? firstCalled : first,
						exclude: store.me?.id
					}
				)
			: []
	);
	const places = $derived<Linkable[]>(
		placing ? suggestPlaces(placing.query, store.db, location.origin) : []
	);
	/** Where what is being typed starts, and how many there are to choose from. */
	const startAt = $derived(partial?.start ?? placing?.start ?? -1);
	const count = $derived(partial ? options.length : places.length);
	const listing = $derived(startAt >= 0 && startAt !== shutAt && count > 0);
	const query = $derived(partial ? `@${partial.query}` : placing ? `#${placing.query}` : null);
	/** What the list hangs from: the @, @@ or # being typed. */
	const lead = $derived(partial ? (partial.summon ? '@@' : '@') : '#');

	// A new list starts at its first name.
	$effect(() => {
		void query;
		active = 0;
	});

	// Once nothing is being typed after an @ or a #, the next one lists again, even where the one
	// put away started (at the start of the box, after a message is sent).
	$effect(() => {
		if (startAt < 0) shutAt = -1;
	});

	// Under the line the mention is on, or over it when there is no room under it.
	$effect(() => {
		if (!listing || !mark || !field) return;
		void value;
		void scrolled;
		const line = mark.offsetHeight;
		const below = mark.offsetTop + line - field.scrollTop + 4;
		const room = (window.visualViewport?.height ?? window.innerHeight) - 16;
		const top = field.getBoundingClientRect().top;
		const up = top + below + listHeight > room && top + below - line - listHeight - 8 > 0;
		listAt = {
			top: up ? below - line - listHeight - 8 : below,
			left: Math.max(0, Math.min(mark.offsetLeft - 8, width - 300))
		};
	});

	function where() {
		caret = field?.selectionStart ?? value.length;
	}

	async function put(out: { text: string; caret: number }) {
		value = out.text;
		await tick();
		field?.focus();
		field?.setSelectionRange(out.caret, out.caret);
		caret = out.caret;
	}

	/**
	 * Put some words in where the caret is, or in place of what is selected,
	 * and the caret after them. The box keeps both while the focus is
	 * elsewhere, and the focus is left where it was.
	 *
	 * Undo only takes back what the browser puts in itself, and it does that
	 * only where the focus is; so with a pointer the box has the focus for as
	 * long as that takes. Where nothing can point, that would bring a phone's
	 * keyboard up over whatever the words were picked from, so there the words
	 * are set, and undo passes them by.
	 */
	export function insert(words: string) {
		if (!field) return;
		const at = document.activeElement;
		let undoable = false;
		if (matchMedia('(hover: hover)').matches) {
			field.focus({ preventScroll: true });
			undoable = document.execCommand('insertText', false, words);
			if (at instanceof HTMLElement && at !== document.body) at.focus({ preventScroll: true });
		}
		if (!undoable) field.setRangeText(words, field.selectionStart, field.selectionEnd, 'end');
		value = field.value;
		where();
		// A box that has grown as tall as it goes is not scrolled to its caret without the focus.
		if (caret === value.length) field.scrollTop = field.scrollHeight;
	}

	function choose(option: Mentionable) {
		if (partial) void put(complete(value, partial, option.handle));
	}

	function link(place: Linkable) {
		if (placing) void put(completePlace(value, placing, `${location.origin}${place.path}`));
	}

	function pickActive() {
		const i = Math.min(active, count - 1);
		if (partial) choose(options[i]);
		else link(places[i]);
	}

	function onkeydown(event: KeyboardEvent) {
		// While a word is being composed, the keys are the input method's.
		if (event.isComposing) return;
		if (listing) {
			const n = count;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				active = event.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
				return;
			}
			if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
				event.preventDefault();
				pickActive();
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				shutAt = startAt;
				return;
			}
		}
		const sends = enterSends ? !event.shiftKey : event.metaKey || event.ctrlKey;
		if (event.key === 'Enter' && sends) {
			event.preventDefault();
			field?.form?.requestSubmit();
			return;
		}
		// Not one meant for a picker that is open beside the box (./EmojiButton.svelte).
		if (event.key === 'Escape' && oncancel && !field?.form?.querySelector(':popover-open')) {
			event.preventDefault();
			event.stopPropagation();
			oncancel();
		}
	}
</script>

<div class="mention-field" bind:clientWidth={width}>
	<textarea
		{id}
		class="field"
		bind:this={field}
		bind:value
		{rows}
		maxlength={limit === undefined ? maxlength : undefined}
		{required}
		{placeholder}
		{enterkeyhint}
		autocomplete="off"
		aria-autocomplete="list"
		aria-controls="{id}-list"
		aria-activedescendant={listing ? `${id}-opt-${active}` : undefined}
		aria-invalid={over > 0 || undefined}
		aria-describedby={over ? `${id}-over` : undefined}
		oninput={where}
		onkeyup={where}
		onpointerup={where}
		onscroll={() => scrolled++}
		onfocus={() => {
			focused = true;
			where();
		}}
		onblur={() => (focused = false)}
		{onkeydown}
		{@attach (node) => {
			if (untrack(() => focus)) node.focus();
		}}></textarea>
	{#if over}
		<p id="{id}-over" class="over small" in:fold out:fold>{counted(over, 'character')} over</p>
	{/if}

	{#if listing}
		<div class="field mirror" aria-hidden="true">
			{value.slice(0, startAt)}<span bind:this={mark}>{lead}</span>
		</div>
	{/if}

	<ul
		id="{id}-list"
		class="list"
		role="listbox"
		aria-label={placing
			? 'Places to link to'
			: partial?.summon
				? 'Members to call to the chat'
				: 'Members to mention'}
		hidden={!listing}
		bind:offsetHeight={listHeight}
		style:top="{listAt.top}px"
		style:left="{listAt.left}px"
	>
		{#if partial?.summon}
			<li class="head small muted" role="presentation">Call to the chat</li>
		{:else if placing}
			<li class="head small muted" role="presentation">Link to</li>
		{/if}
		{#each places as place, i (place.path)}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				id="{id}-opt-{i}"
				role="option"
				aria-selected={i === active}
				style:--spot={place.label.ink}
				onmousedown={(event) => event.preventDefault()}
				onclick={() => link(place)}
			>
				<i class="place-swatch" aria-hidden="true"></i>
				<span class="opt">
					<span class="opt-name">{place.label.what}</span>
				</span>
				<span class="opt-note small">{place.kind}</span>
			</li>
		{/each}
		{#each options as option, i (option.did)}
			{const said = $derived(note?.(option, !!partial?.summon) ?? null)}
			<!-- The box keeps the focus: the list is worked from it, by arrow keys or a press. -->
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<li
				id="{id}-opt-{i}"
				role="option"
				aria-selected={i === active}
				onmousedown={(event) => event.preventDefault()}
				onclick={() => choose(option)}
			>
				<Disc author={{ id: option.did, name: option.name }} size={28} />
				<span class="opt">
					<span class="opt-name">{option.name}</span>
					<span class="opt-handle mono">{partial?.summon ? '@@' : '@'}{option.handle}</span>
				</span>
				{#if said}<span class="opt-note small">{said}</span>{/if}
			</li>
		{/each}
	</ul>
	<p class="sr-only" aria-live="polite">
		{!listing
			? ''
			: placing
				? `${count} ${count === 1 ? 'place' : 'places'} to link to. Up and down to choose, Enter to put one in.`
				: `${count} ${count === 1 ? 'member' : 'members'} to ${partial?.summon ? 'call to the chat' : 'mention'}. Up and down to choose, Enter to put one in.`}
	</p>
</div>

<style>
	.mention-field {
		position: relative;
		width: 100%;
	}

	.over {
		padding-top: 4px;
		font-weight: 600;
		color: var(--danger);
	}

	/* The box and its hidden copy wrap their words the same way. */
	textarea,
	.mirror {
		white-space: pre-wrap;
		overflow-wrap: break-word;
		word-break: normal;
	}

	.mirror {
		position: absolute;
		inset: 0 0 auto;
		height: auto;
		overflow: hidden;
		visibility: hidden;
		pointer-events: none;
		line-height: 1.45;
	}

	.list {
		position: absolute;
		z-index: 5;
		width: min(300px, 100%);
		display: grid;
		padding: 4px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.list[hidden] {
		display: none;
	}

	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 8px;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.list li:hover,
	.list li[aria-selected='true'] {
		background: var(--bg-tertiary);
	}

	.opt {
		display: grid;
		min-width: 0;
	}

	.opt-name,
	.opt-handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.opt-name {
		font-weight: 600;
	}

	.opt-handle {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.place-swatch {
		flex: none;
		width: 12px;
		height: 12px;
		margin: 0 8px 0 4px;
		background: var(--spot);
		border-radius: 3px;
	}

	.opt-note {
		flex: none;
		margin-left: auto;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.list .head {
		min-height: 0;
		padding: 4px 8px 2px;
		cursor: default;
	}

	.list .head:hover {
		background: none;
	}
</style>
