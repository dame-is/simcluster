<script lang="ts">
	import type { GroupId } from './emoji.ts';

	/**
	 * The drawing for a group of emoji, on the emoji picker's strip
	 * (./EmojiPicker.svelte): lines in the ink around it, so that the strip
	 * doesn't read as one more row of emoji to pick from. `lately` is for the
	 * ones used last, at the top.
	 */
	let { id }: { id: GroupId | 'lately' } = $props();

	const PATHS: Record<GroupId | 'lately', string> = {
		lately: 'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM10 6.5V10l2.5 1.7',
		faces:
			'M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM7.2 11.4a3.4 3.4 0 0 0 5.6 0M7.8 8.2h.01M12.2 8.2h.01',
		people: 'M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 16.5a6 6 0 0 1 12 0',
		nature: 'M5.6 14.4C3.4 8.6 8.2 4 16.3 3.7c.4 8.4-4.6 13-10.7 10.7ZM3.5 16.5 11.5 8.5',
		food: 'M4 7.5h9v5.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3ZM13 8.8h1.4a2 2 0 0 1 0 4H13M7 3v1.8M10 3v1.8',
		travel:
			'M10 17c3.4-3.3 5.2-6.1 5.2-8.5a5.2 5.2 0 0 0-10.4 0C4.8 10.9 6.6 13.7 10 17ZM10 10.3a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z',
		fun: 'M6.5 3.5h7V8a3.5 3.5 0 0 1-7 0ZM6.5 5H4c0 2.3.9 3.6 2.7 4M13.5 5H16c0 2.3-.9 3.6-2.7 4M10 11.5v5M7 16.5h6',
		things: 'M7.5 13.5C5.9 12.5 5 11 5 9a5 5 0 0 1 10 0c0 2-.9 3.5-2.5 4.5ZM8 16.5h4',
		signs: 'M8 3.5l-1.6 13M13.6 3.5l-1.6 13M4 7.5h12.5M3.5 12.5H16',
		flags: 'M5 17V3.5M5 4h10.5L13 7.7l2.5 3.8H5'
	};
</script>

<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
	<path
		d={PATHS[id]}
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
</svg>
