<script lang="ts">
	import { tick } from 'svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { complete, suggestMembers, typingAt, type Mentionable } from './mentions.ts';
	import { people } from './people.svelte.ts';

	/**
	 * A box to write a line of chat or a forum post in. Typing @ lists
	 * members to mention, people already in the thread (or the chat) first,
	 * and narrows the list as a name or handle is typed (./mentions.ts says
	 * why it is the group's own list and not Bluesky's search). With
	 * `summons`, as in the chat, @@ lists members to call there instead
	 * (./summons.ts), whoever is around elsewhere first. Up and down choose,
	 * Enter or Tab puts the handle in, Escape puts the list away. Ctrl or ⌘
	 * and Enter sends the form, and so does Enter alone with `enterSends`
	 * (Shift and Enter then starts a new line); Escape with no list open
	 * calls `oncancel`, if there is one.
	 *
	 * The list hangs under the line being written, found by a hidden copy of
	 * the text set the same way as the box, or over it where there is no
	 * room under it.
	 */
	let {
		id,
		value = $bindable(''),
		field = $bindable(),
		rows = 4,
		maxlength = 4000,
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
		maxlength?: number;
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

	const partial = $derived(focused ? typingAt(value, caret, summons) : null);
	const options = $derived<Mentionable[]>(
		partial
			? suggestMembers(people.all, partial.query, {
					first: partial.summon ? firstCalled : first,
					exclude: store.me?.id
				})
			: []
	);
	const listing = $derived(!!partial && partial.start !== shutAt && options.length > 0);
	const query = $derived(partial?.query ?? null);

	// A new list starts at its first name.
	$effect(() => {
		void query;
		active = 0;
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

	async function choose(option: Mentionable) {
		if (!partial) return;
		const out = complete(value, partial, option.handle);
		value = out.text;
		await tick();
		field?.focus();
		field?.setSelectionRange(out.caret, out.caret);
		caret = out.caret;
	}

	function onkeydown(event: KeyboardEvent) {
		if (listing && partial) {
			const n = options.length;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				active = event.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
				return;
			}
			if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
				event.preventDefault();
				void choose(options[Math.min(active, n - 1)]);
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				shutAt = partial.start;
				return;
			}
		}
		const sends = enterSends
			? !event.shiftKey && !event.isComposing
			: event.metaKey || event.ctrlKey;
		if (event.key === 'Enter' && sends) {
			event.preventDefault();
			field?.form?.requestSubmit();
			return;
		}
		if (event.key === 'Escape' && oncancel) {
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
		{maxlength}
		{required}
		{placeholder}
		{enterkeyhint}
		autocomplete="off"
		aria-autocomplete="list"
		aria-controls="{id}-list"
		aria-activedescendant={listing ? `${id}-opt-${active}` : undefined}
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
			if (focus) node.focus();
		}}></textarea>

	{#if listing && partial}
		<div class="field mirror" aria-hidden="true">
			{value.slice(0, partial.start)}<span bind:this={mark}>{partial.summon ? '@@' : '@'}</span>
		</div>
	{/if}

	<ul
		id="{id}-list"
		class="list"
		role="listbox"
		aria-label={partial?.summon ? 'Members to call to the chat' : 'Members to mention'}
		hidden={!listing}
		bind:offsetHeight={listHeight}
		style:top="{listAt.top}px"
		style:left="{listAt.left}px"
	>
		{#if partial?.summon}
			<li class="head small muted" role="presentation">Call to the chat</li>
		{/if}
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
		{listing
			? `${options.length} ${options.length === 1 ? 'member' : 'members'} to ${partial?.summon ? 'call to the chat' : 'mention'}. Up and down to choose, Enter to put one in.`
			: ''}
	</p>
</div>

<style>
	.mention-field {
		position: relative;
		width: 100%;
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

	/* Where they are, or that they are here: at the row's end. */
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
