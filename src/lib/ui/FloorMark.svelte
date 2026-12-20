<script lang="ts">
	import { FLOOR, ROOMS, type RoomId } from '#lib/rooms.ts';

	/**
	 * The floor in small: every room where it sits, in its own colour. With
	 * `here`, that room is drawn solid and the others step back, so the mark
	 * says where on the floor a page is.
	 */
	let { here = null, height = 15 }: { here?: RoomId | null; height?: number } = $props();

	// The rooms without the clear cell round them.
	const cols = FLOOR.wide.cols - 2;
	const rows = FLOOR.wide.rows - 2;
</script>

<svg
	class="mark"
	viewBox="1 1 {cols} {rows}"
	width={(height * cols) / rows}
	{height}
	aria-hidden="true"
>
	{#each ROOMS as room (room.id)}
		<rect
			x={room.wide.x}
			y={room.wide.y}
			width={room.wide.w}
			height={room.wide.h}
			rx="0.6"
			fill={room.color}
			opacity={here && here !== room.id ? 0.28 : 1}
		/>
	{/each}
</svg>

<style>
	.mark {
		flex: none;
		display: block;
	}
</style>
