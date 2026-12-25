<script lang="ts">
	/**
	 * Two people, as two shapes on the room's paper: you in the room's ink, and
	 * someone else in outline, who fills in once you have both said yes. What
	 * they have in common is drawn as ties from one to the other, each with its
	 * name where there is the width for it. It says nothing the words under it
	 * don't, so a screen reader passes it over.
	 */
	let {
		ties = null,
		met = false
	}: {
		/** What they have in common, up to three. Null while there is nobody to be tied to. */
		ties?: readonly string[] | null;
		/** Both have said yes. */
		met?: boolean;
	} = $props();

	/** The most of a tie's name there is room for between the two. */
	const MOST = 26;
	const ROWS = [
		{ d: 'M176 76 L544 62', y: 56 },
		{ d: 'M196 130 L526 134', y: 119 },
		{ d: 'M168 182 L552 194', y: 175 }
	];
	const short = (text: string) => {
		const letters = [...text];
		return letters.length > MOST
			? `${letters
					.slice(0, MOST - 1)
					.join('')
					.trimEnd()}…`
			: text;
	};
	/** One tie goes across the middle. With no names for what they share, there is still a tie. */
	const rows = $derived.by(() => {
		if (!ties) return [];
		const names = ties.length ? ties.slice(0, 3) : [''];
		const at = names.length === 1 ? [1] : names.length === 2 ? [0, 2] : [0, 1, 2];
		return names.map((name, i) => ({ ...ROWS[at[i]], name: short(name) }));
	});
</script>

<svg class="pair" viewBox="0 0 720 250" aria-hidden="true" data-met={met ? '' : undefined}>
	{#each rows as row (row.y)}
		<path class="tie" d={row.d} />
		<text x="362" y={row.y}>{row.name}</text>
	{/each}
	<path
		class="you"
		d="M58 58C74 22 122 34 150 30c40-6 66 20 58 54-6 24 12 40 6 72-8 40-46 32-66 52-26 24-74 22-92-8-14-24 2-42-8-68-8-22-2-50 10-74Z"
	/>
	<path
		class="net"
		d="M96 80 176 76M96 80 104 176M176 76 196 130M104 176 168 182M196 130 168 182M96 80 196 130"
	/>
	{#each [[96, 80], [176, 76], [196, 130], [104, 176], [168, 182]] as [cx, cy] (cx)}
		<circle {cx} {cy} r="11" />
	{/each}
	<g class="other" transform="translate(160 0)">
		<path
			class="them"
			d="M364 40c26-22 58-4 86-10 38-8 70 14 66 50-2 24-20 34-12 62 10 38-14 74-52 72-26-2-42 14-72 4-36-12-38-44-28-68 8-20-14-34-12-60 2-22 8-38 24-50Z"
		/>
		<path
			class="net"
			d="M384 62 462 84M384 62 366 134M462 84 468 160M366 134 392 194M468 160 392 194M366 134 462 84"
		/>
		{#each [[384, 62], [462, 84], [366, 134], [468, 160], [392, 194]] as [cx, cy] (cx)}
			<circle {cx} {cy} r="11" />
		{/each}
	</g>
</svg>

<style>
	.pair {
		/* The other one's ink, thinned while nobody knows who they are. */
		--thin: color-mix(in srgb, var(--data-2) 45%, var(--bg-elevated));
		display: block;
		width: min(100%, 760px);
		margin-inline: auto;
		padding-block: 12px;
	}

	.you {
		fill: var(--room);
	}

	.them {
		fill: color-mix(in srgb, var(--data-2) 10%, var(--bg-elevated));
		stroke: var(--data-2);
		stroke-width: 3;
		stroke-dasharray: 9 9;
		stroke-linecap: round;
		transition: fill var(--motion-panel) var(--ease-soft);
	}

	.net {
		fill: none;
		stroke: var(--bg-primary);
		stroke-width: 6;
		stroke-linecap: round;
	}

	circle {
		fill: var(--bg-primary);
	}

	.other :is(.net, circle) {
		transition:
			fill var(--motion-panel) var(--ease-soft),
			stroke var(--motion-panel) var(--ease-soft);
	}

	.pair:not([data-met]) .other .net {
		stroke: var(--thin);
		stroke-width: 3;
	}

	.pair:not([data-met]) .other circle {
		fill: var(--thin);
	}

	[data-met] .them {
		fill: var(--data-2);
		stroke: none;
	}

	.tie {
		stroke: var(--data-3);
		stroke-width: 7;
		stroke-linecap: round;
	}

	text {
		fill: var(--text-primary);
		font-size: 19px;
		font-weight: 700;
		text-anchor: middle;
	}

	/* Too small to read on a phone. The words under the drawing say what they are. */
	@media (max-width: 760px) {
		text {
			display: none;
		}
	}
</style>
