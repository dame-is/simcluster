<script lang="ts">
	import { NOBODY_SEES } from '#lib/atproto/spaceless.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAhead } from '#lib/data/text.ts';
	import { fold } from '#lib/ui/motion.ts';
	import { settings } from './settings.svelte.ts';
	import StatusChoice from './StatusChoice.svelte';

	/**
	 * Whether other members see where you are, and the way to change it, in
	 * one small piece that goes wherever you are shown: the account menu,
	 * who is in a room (its discs), the list of who is around, your card in
	 * the halls, your row in the chat, and the Presence page under Settings
	 * (src/routes/settings/presence). Above it, your status
	 * (./StatusChoice.svelte), which goes with where you are; that page gives
	 * the status a card of its own instead (`status` false).
	 *
	 * It says how things stand (shown, or hidden until when), and hides you
	 * for an hour, a day, a week or until you show yourself again: four
	 * lengths of time joined into one control, with "Hide" beside it where
	 * there is room. Hiding again while hidden starts the time over. Nothing
	 * can be pressed until the tab knows what you chose last
	 * (src/lib/settings/settings.svelte.ts).
	 *
	 * `brief` is for under a row that already says how things stand
	 * (./PresenceFold.svelte): it leaves out the line that says you are shown,
	 * and keeps the line while you are hidden, for the way to show yourself
	 * again.
	 *
	 * A member who can only read the rooms is seen by nobody, whatever they
	 * would choose, so for them it is a line saying that and no buttons.
	 */

	let { status = true, brief = false }: { status?: boolean; brief?: boolean } = $props();

	const HOUR = 60 * 60_000;
	const SPANS = [
		{ name: '1 hour', ms: HOUR },
		{ name: '1 day', ms: 24 * HOUR },
		{ name: '1 week', ms: 7 * 24 * HOUR },
		{ name: 'Always', ms: null }
	] as const;

	const id = $props.id();
	const hidden = $derived(settings.hidden);
	const state = $derived.by(() => {
		if (!settings.known) return 'Reading your settings…';
		if (!hidden) return 'Members see where you are';
		if (settings.presenceUntil === null) return 'Hidden until you show yourself';
		return `Hidden until ${timeAhead(settings.presenceUntil, clock.now)}`;
	});
</script>

{#if store.readOnly}
	<p class="small muted">{NOBODY_SEES}</p>
{:else}
	<div class="choice">
		{#if status}
			<StatusChoice />
		{/if}
		{#if brief}
			<!-- The line below comes and goes in brief, so what it would say is said here as well. -->
			<p class="sr-only" aria-live="polite">{state}</p>
		{/if}
		{#if !brief || hidden || !settings.known}
			<div class="state" transition:fold>
				<p id="{id}-state" aria-live={brief ? undefined : 'polite'}>
					<i class="dot" data-hidden={hidden || undefined} aria-hidden="true"></i>
					{state}
				</p>
				{#if hidden}
					<button
						class="btn"
						data-size="small"
						data-kind="primary"
						type="button"
						onclick={() => settings.reveal()}
					>
						Show me
					</button>
				{/if}
			</div>
		{/if}
		<div class="spans" role="group" aria-labelledby="{id}-hide">
			<p id="{id}-hide" class="small muted">
				{#if hidden}
					Change how long
				{:else}
					Hide<span class="sr-only"> where you are</span>
				{/if}
			</p>
			<div class="row">
				{#each SPANS as span (span.name)}
					<button
						class="btn"
						data-size="small"
						type="button"
						disabled={!settings.known}
						onclick={() => settings.hide(span.ms)}
					>
						{span.name}
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	.choice {
		display: grid;
		gap: 10px;
	}

	.state {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		justify-content: space-between;
		min-height: 30px;
	}

	.state p {
		display: flex;
		gap: 8px;
		align-items: center;
		font-weight: 600;
	}

	/* Shown: a live dot, as on the list of who is around. Hidden: the same dot, drawn as a dashed ring. */
	.dot {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.dot[data-hidden] {
		background: none;
		outline: 1.5px dashed var(--text-secondary);
		outline-offset: -1px;
	}

	/* What the control does, and the control: side by side where there is room, as "Hide" has, and stacked where not. */
	.spans {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: center;
	}

	.spans p {
		flex: none;
	}

	/*
	 * The four lengths of time are one choice, so they are drawn as one thing:
	 * joined edge to edge, each sharing a rule with the next. Apart, they read
	 * as four buttons like any others near them.
	 */
	.row {
		flex: 1 1 16em;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	.row .btn {
		padding-inline: 4px;
		border-radius: 0;
	}

	.row .btn + .btn {
		margin-left: calc(var(--edge) * -1);
	}

	.row .btn:first-child {
		border-radius: var(--radius-control) 0 0 var(--radius-control);
	}

	.row .btn:last-child {
		border-radius: 0 var(--radius-control) var(--radius-control) 0;
	}

	/* The one under the pointer or holding the focus shows its whole edge over its neighbours'. */
	.row .btn:is(:hover, :focus-visible) {
		position: relative;
	}
</style>
