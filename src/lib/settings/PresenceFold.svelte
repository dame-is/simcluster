<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAhead } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import PresenceChoice from './PresenceChoice.svelte';
	import { settings } from './settings.svelte.ts';

	/**
	 * You, at the foot of a list of who is around, folded into one row so the
	 * list keeps the room: your disc, where you are, your status in a line,
	 * and whether the other members see where you are (a dot while they do, a
	 * dashed ring and "Hidden" while they don't). Pressing the row unfolds
	 * your status and who sees where you are in full (./PresenceChoice.svelte),
	 * and pressing it again folds them away. The list it is in can fold it
	 * when it is put away (`open`, bound), so it opens short again.
	 *
	 * `where` false is for a list that already says where you are, such as a
	 * room's.
	 */
	let { where = true, open = $bindable(false) }: { where?: boolean; open?: boolean } = $props();

	const id = $props.id();

	const me = $derived(presence.people.find((person) => person.you));
	const room = $derived(roomById(presence.place));
	const status = $derived(settings.liveStatus);
	const hidden = $derived(settings.hidden || store.readOnly);
	const seen = $derived.by(() => {
		if (store.readOnly) return 'Nobody sees where you are';
		if (!settings.known) return 'Reading your settings';
		if (!hidden) return 'Members see where you are';
		if (settings.presenceUntil === null) return 'Hidden until you show yourself';
		return `Hidden until ${timeAhead(settings.presenceUntil, clock.now)}`;
	});
	const statusWords = $derived(status ? `${status.emoji} ${status.text}`.trim() : 'No status');
</script>

<div class="fold" data-open={open || undefined}>
	<button
		class="head"
		type="button"
		aria-expanded={open}
		aria-controls="{id}-more"
		aria-label="You{where
			? `, ${room ? `in ${room.name}` : 'between rooms'}`
			: ''}. Status: {statusWords}. {seen}. {open
			? 'Fold away'
			: 'Change your status and who sees where you are'}"
		title={open ? 'Fold away' : 'Your status, and who sees where you are'}
		onclick={() => (open = !open)}
	>
		{#if me}<Disc person={me} size={26} badge={false} />{/if}
		<span class="words" aria-hidden="true">
			<span class="line">
				<strong>You</strong>
				{#if where}
					<span class="where mono" style:--room={room?.color}>
						{#if room}<i class="swatch"></i>{/if}
						{room ? room.name : 'between rooms'}
					</span>
				{/if}
			</span>
			<span class="status" data-none={!status || undefined}>
				{#if status}
					<span class="emoji">{status.emoji}</span>
					{#if status.text}<span class="text">{status.text}</span>{/if}
				{:else}
					No status
				{/if}
			</span>
		</span>
		<span class="seen mono" data-hidden={hidden || undefined} aria-hidden="true">
			<i class="dot"></i>
			{hidden ? 'Hidden' : 'Shown'}
		</span>
		<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
			<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</button>
	{#if open}
		<div id="{id}-more" class="more" transition:fold>
			<PresenceChoice brief />
		</div>
	{/if}
</div>

<style>
	.fold {
		display: grid;
	}

	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 4px 8px;
		font: inherit;
		color: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.head:hover {
			background: var(--bg-secondary);
		}
	}

	.words {
		display: grid;
		min-width: 0;
		line-height: 1.3;
	}

	.line {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}

	.where {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		overflow: hidden;
		font-size: calc(0.78rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
		white-space: nowrap;
	}

	.swatch {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}

	.status {
		display: flex;
		gap: 5px;
		align-items: baseline;
		min-width: 0;
		font-size: 0.82rem;
		color: var(--text-secondary);
	}

	.status[data-none] {
		color: var(--text-tertiary);
	}

	.emoji {
		flex: none;
	}

	.text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Whether they see where you are: a tag, with the dot PresenceChoice draws. */
	.seen {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 7px;
		font-size: calc(0.72rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-secondary);
		border: var(--edge) solid var(--border-subtle);
		border-radius: 999px;
	}

	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.seen[data-hidden] .dot {
		background: none;
		outline: 1.5px dashed var(--text-secondary);
		outline-offset: -1px;
	}

	.chevron {
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.fold[data-open] .chevron {
		rotate: 180deg;
	}

	.more {
		padding: 6px 8px 4px;
	}
</style>
