<script lang="ts">
	import { placeColor } from './load.ts';
	import { TIER_NAME, type Directory, type Member } from './members.ts';

	/**
	 * Which label an account carries, with a swatch beside it. The swatch is
	 * solid for the simcluster label and an outline for simfriends, and its
	 * colour is the one the map gives the finest community the account sits
	 * in.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();
</script>

<span class="tier">
	<i data-tier={member.tier} style:--place={placeColor(directory, member.path)} aria-hidden="true"
	></i>
	<span>{TIER_NAME[member.tier]}</span>
</span>

<style>
	/*
	 * The swatch and the word sit on one line, centred on each other. The
	 * word's box is cut down to its capitals where the browser can do that
	 * (text-box), and the square is as tall as a capital, so the square is
	 * centred on the letters themselves. Centred on the whole line of type
	 * it would sit a little low, since a line has more room under its
	 * letters than over them. The word still gives the pair its baseline,
	 * so it lines up with whatever is set beside it.
	 */
	.tier {
		display: inline-flex;
		gap: 0.5em;
		align-items: center;
		line-height: 1;
		white-space: nowrap;
	}

	.tier > span {
		align-self: baseline;
		text-box: trim-both cap alphabetic;
	}

	i {
		flex: none;
		width: 1cap;
		height: 1cap;
		background: color-mix(in srgb, var(--place) 18%, transparent);
		border: 1.5px solid var(--place);
		border-radius: 2px;
	}

	i[data-tier='simcluster'] {
		background: var(--place);
	}
</style>
