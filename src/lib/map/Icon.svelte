<!--
  The map's few line icons, drawn here so the room needs no icon package.
-->
<script lang="ts" module>
	type Shape =
		| { path: string }
		| { circle: [cx: number, cy: number, r: number]; solid?: boolean }
		| { rect: [x: number, y: number, w: number, h: number, rx: number] };

	const ICONS = {
		minus: [{ path: 'M5 12h14' }],
		plus: [{ path: 'M5 12h14M12 5v14' }],
		x: [{ path: 'M6 6l12 12M18 6 6 18' }],
		check: [{ path: 'M5 12.5 9.5 17 19 7.5' }],
		back: [{ path: 'M19 12H5M11 6l-6 6 6 6' }],
		search: [{ circle: [11, 11, 7] }, { path: 'm20 20-3.6-3.6' }],
		fit: [
			{
				path: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4'
			}
		],
		full: [{ path: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7' }],
		shapes: [
			{ path: 'M12 3l4.5 7.5h-9z' },
			{ circle: [7.5, 16.5, 3.5] },
			{ rect: [14, 13, 7, 7, 1] }
		],
		sliders: [
			{ path: 'M4 7h9M19 7h1M4 17h1M11 17h9' },
			{ circle: [16, 7, 2.5] },
			{ circle: [8, 17, 2.5] }
		],
		type: [{ path: 'M5 7V4h14v3M12 4v16M9 20h6' }],
		locate: [
			{ circle: [12, 12, 6] },
			{ circle: [12, 12, 1.5], solid: true },
			{ path: 'M12 2v4M12 18v4M2 12h4M18 12h4' }
		],
		ban: [{ circle: [12, 12, 9] }, { path: 'M5.6 5.6l12.8 12.8' }],
		tie: [{ path: 'M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19' }],
		info: [{ circle: [12, 12, 9] }, { path: 'M12 11v6M12 7.5v.5' }],
		panel: [{ rect: [3, 4.5, 18, 15, 2] }, { path: 'M15 4.5v15' }]
	} satisfies Record<string, Shape[]>;

	export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
	let { name, size = 14 }: { name: IconName; size?: number } = $props();

	const shapes: Shape[] = $derived(ICONS[name]);
</script>

<svg
	class="nx-icon"
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#each shapes as shape, i (i)}
		{#if 'path' in shape}
			<path d={shape.path} />
		{:else if 'circle' in shape}
			<circle
				cx={shape.circle[0]}
				cy={shape.circle[1]}
				r={shape.circle[2]}
				fill={shape.solid ? 'currentColor' : undefined}
			/>
		{:else}
			<rect
				x={shape.rect[0]}
				y={shape.rect[1]}
				width={shape.rect[2]}
				height={shape.rect[3]}
				rx={shape.rect[4]}
			/>
		{/if}
	{/each}
</svg>
