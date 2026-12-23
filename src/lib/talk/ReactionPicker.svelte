<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import EmojiPicker from './EmojiPicker.svelte';
	import { picker, reacts, usedEmoji } from './reacting.svelte.ts';

	/**
	 * The emoji picker for reactions, one for the whole site
	 * (./reacting.svelte.ts says why), drawn by the layout. Whatever wants a
	 * reaction opens it beside itself with picker.open. Picking an emoji puts
	 * it on, and one you have on already is drawn pressed, and taken off.
	 */

	const target = $derived(
		picker.for ? { anchor: picker.for.anchor, what: `to ${picker.for.what}` } : null
	);

	/** The emoji you have on it already. */
	const mine = $derived.by(() => {
		const me = store.me?.id;
		const on = picker.for && me ? reacts.of(picker.for.on, picker.for.id) : [];
		return new Set(on.filter((tally) => tally.by.includes(me!)).map((tally) => tally.emoji));
	});

	function pick(emoji: string) {
		const t = picker.for;
		if (!t) return;
		const had = store.reacted(t.on, t.id, emoji);
		if (store.react(t.on, t.id, emoji) && !had) usedEmoji(emoji);
	}
</script>

<EmojiPicker
	id="reaction-picker"
	title="React"
	{target}
	pressed={(emoji) => mine.has(emoji)}
	onpick={pick}
	onclose={() => picker.close()}
/>
