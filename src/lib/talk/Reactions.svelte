<script lang="ts">
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { pop } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import ReactButton from './ReactButton.svelte';
	import { reacts, usedEmoji } from './reacting.svelte.ts';
	import { whoReacted, type ReactionOn } from './reactions.ts';

	/**
	 * The reactions on a chat line, a thread or a reply: one tally an emoji,
	 * with how many put it on, and, with `add`, the button for adding another
	 * at the end. Nothing at all while there are none: the button for the
	 * first one is wherever the thing keeps its other actions. Where that
	 * button is always in sight (the forum's), `add` is left off.
	 *
	 * Pressing a tally puts that emoji on as yours, or takes yours off. Yours
	 * are drawn pressed. Pointing at one says who put it on.
	 */
	let {
		on,
		id,
		what,
		add = true,
		class: extra = ''
	}: {
		on: ReactionOn;
		id: string;
		/** What it is, for a screen reader: "this line", "the reply from Ada". */
		what: string;
		/** Whether the row ends with a button for adding a reaction. */
		add?: boolean;
		class?: string;
	} = $props();

	const list = $derived(reacts.of(on, id));
	const me = $derived(store.me?.id ?? null);

	function toggle(emoji: string) {
		const had = store.reacted(on, id, emoji);
		if (store.react(on, id, emoji) && !had) usedEmoji(emoji);
	}
</script>

{#if list.length}
	<ul class="reactions {extra}" aria-label="Reactions to {what}">
		{#each list as tally (tally.emoji)}
			{const mine = $derived(!!me && tally.by.includes(me))}
			{const who = $derived(
				whoReacted(tally.by, me, (did) => (hidden.why(did) ? null : nameOf(did)))
			)}
			<li in:pop out:pop>
				<button
					class="tally"
					type="button"
					aria-pressed={mine}
					title="{who} reacted with {tally.emoji}"
					onclick={() => toggle(tally.emoji)}
				>
					<span class="emoji" aria-hidden="true">{tally.emoji}</span>
					<span class="n" aria-hidden="true"><Roll value={tally.by.length} /></span>
					<span class="sr-only">{tally.emoji}, {who}</span>
				</button>
			</li>
		{/each}
		{#if add}
			<li class="more">
				<ReactButton {on} {id} {what} />
			</li>
		{/if}
	</ul>
{/if}

<style>
	.reactions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}

	.tally {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 26px;
		padding: 0 8px 0 6px;
		font: inherit;
		font-size: 0.84rem;
		font-weight: 600;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--bg-secondary);
		border: var(--edge) solid transparent;
		border-radius: 999px;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft),
			color var(--motion-quick) var(--ease-soft);
	}

	.tally:hover {
		border-color: var(--border-strong);
	}

	/* Yours: in the room's ink, so you can see what you have put on. */
	.tally[aria-pressed='true'] {
		color: var(--text-primary);
		background: color-mix(in srgb, var(--room, var(--text-accent)) 16%, transparent);
		border-color: var(--room, var(--text-accent));
	}

	.emoji {
		font-size: 1rem;
		line-height: 1;
	}

	.n {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.9rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
	}

	.more :global(.react) {
		height: 26px;
		border-radius: 999px;
	}

	@media (max-width: 760px) {
		.tally,
		.more :global(.react) {
			height: 32px;
		}
	}
</style>
