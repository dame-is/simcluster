<!--
  A switch: a few buttons side by side of which one is pressed, each as wide
  as the others. The pressed look slides to whichever is pressed (`thumb` in
  src/lib/ui/motion.ts, and the `.switch` rules in src/motion.css, which
  hold still for anyone who asks for less motion).

  It is named by `label`, or by the heading whose id is `labelledby`. With
  `wide` it fills the line it is on; otherwise it is as wide as its words.
  The settings pages use it (src/routes/settings).
-->
<script lang="ts" generics="T extends string">
	import { thumb } from './motion.ts';

	let {
		options,
		value,
		pick,
		label,
		labelledby,
		wide = false
	}: {
		options: readonly { id: T; name: string }[];
		/** The one that is pressed. */
		value: T;
		/** Called with the one pressed. */
		pick: (id: T) => void;
		label?: string;
		labelledby?: string;
		wide?: boolean;
	} = $props();
</script>

<div
	class="options switch"
	role="group"
	aria-label={label}
	aria-labelledby={labelledby}
	data-wide={wide || undefined}
	style:--options={options.length}
	{@attach thumb}
>
	{#each options as option (option.id)}
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={value === option.id}
			onclick={() => pick(option.id)}
		>
			{option.name}
		</button>
	{/each}
</div>

<style>
	.options {
		display: inline-grid;
		grid-template-columns: repeat(var(--options), minmax(0, 1fr));
		gap: 4px;
		max-width: 100%;
	}

	.options[data-wide] {
		display: grid;
	}

	/* A phone has the room for a thumb only when the buttons share the whole line. */
	@media (max-width: 760px) {
		.options {
			display: grid;
		}
	}
</style>
