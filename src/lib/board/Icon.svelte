<!--
  The whiteboard's few line icons, drawn here so the room needs no icon package.
-->
<script lang="ts" module>
	const ICONS = {
		move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
		marker: 'M14.5 4.5l5 5L9.5 19.5H4.5v-5zM12 7l5 5',
		eraser:
			'M8 19.5h12M4.8 14.7l9.4-9.4a1.6 1.6 0 0 1 2.3 0l3.2 3.2a1.6 1.6 0 0 1 0 2.3l-8.7 8.7H8.4zM9.3 10.2l4.5 4.5',
		note: 'M5 4.5h14v9.5l-5.5 5.5H5zM13.5 19.5V14H19',
		undo: 'M9 13.5 4.5 9 9 4.5M4.5 9h10a5 5 0 0 1 0 10H11',
		minus: 'M5 12h14',
		plus: 'M5 12h14M12 5v14',
		fit: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4'
	};

	export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
	let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	<path d={ICONS[name]} />
</svg>
