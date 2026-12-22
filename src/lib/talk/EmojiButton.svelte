<script lang="ts">
	import EmojiPicker, { type EmojiTarget } from './EmojiPicker.svelte';
	import { usedEmoji } from './reacting.svelte.ts';

	/**
	 * The button beside a box for writing that opens an emoji picker, to put
	 * emoji in what is being written (./Channel.svelte). It is the picker the
	 * reactions have (./EmojiPicker.svelte), with the same emoji to hand,
	 * except that it stays open after a pick, since people often want a few
	 * in a row. Pressed again, the button puts it away.
	 *
	 * With a pointer, the box gets the focus once the picker is put away, so
	 * that writing goes on from there. Where nothing can point the button gets
	 * it, since the box would bring a phone's keyboard up.
	 *
	 * The picker shuts itself on any press outside it, this button included,
	 * before the press arrives here; so whether it was open is noted as the
	 * press starts, as ./ReactButton.svelte does. A press by keys (`detail` is
	 * 0) has no such start, so for one of those the note is not looked at: it
	 * can be left over from a press that was dragged off the button.
	 */
	let {
		field,
		onpick
	}: {
		/** The box the emoji go into. */
		field: HTMLElement | undefined;
		/** An emoji was picked. */
		onpick: (emoji: string) => void;
	} = $props();

	const uid = $props.id();
	let button = $state<HTMLButtonElement>();
	let target = $state.raw<EmojiTarget | null>(null);
	/** What has gone in since the picker was opened, latest last, for a screen reader: the focus stays in the picker. */
	let added = $state<string[]>([]);
	let wasOpen = false;

	function press(event: MouseEvent) {
		const was = event.detail > 0 && wasOpen;
		wasOpen = false;
		if (!button) return;
		const back = matchMedia('(hover: none)').matches ? undefined : field;
		if (was || target) {
			target = null;
			back?.focus();
			return;
		}
		added = [];
		target = { anchor: button, what: 'for your message', clearOf: field, back };
	}
</script>

<button
	class="btn pick"
	type="button"
	aria-haspopup="dialog"
	aria-expanded={!!target}
	title="Pick an emoji"
	bind:this={button}
	onpointerdown={() => (wasOpen = !!target)}
	onclick={press}
>
	<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
		<circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.5" />
		<path
			d="M7 11.8c.7 1.1 1.8 1.7 3 1.7s2.3-.6 3-1.7"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
		<circle cx="7.6" cy="8.2" r="1" fill="currentColor" />
		<circle cx="12.4" cy="8.2" r="1" fill="currentColor" />
	</svg>
	<span class="sr-only">Pick an emoji for your message</span>
</button>
<EmojiPicker
	id="{uid}-emoji"
	title="Pick an emoji"
	{target}
	stay
	onpick={(emoji) => {
		onpick(emoji);
		usedEmoji(emoji);
		added.push(emoji);
	}}
	onclose={() => (target = null)}
/>
<p class="sr-only" aria-live="polite">
	{added.length ? `${added.at(-1)} put in, ${added.length} so far.` : ''}
</p>

<style>
	.pick {
		flex: none;
		width: 40px;
		padding: 0;
		color: var(--text-secondary);
	}

	.pick[aria-expanded='true'] {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}
</style>
