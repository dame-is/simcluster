<script lang="ts">
	import PoetryRoom from '#lib/poetry/PoetryRoom.svelte';
	import { roomById, subroomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('create')!;
	const sub = subroomById('poetry');
</script>

<RoomShell {room} {sub}>
	<!-- The studio's shape while the rooms open: what the words are from, the field, and the heap. -->
	{#snippet bones()}
		<div class="wait">
			<div class="pick">
				<i class="bone" data-shape="block" style:--bone-w="7em" style:--bone-h="32px"></i>
				<i class="bone" data-shape="block" style:--bone-w="6em" style:--bone-h="32px"></i>
				<i class="bone" data-shape="block" style:--bone-w="6em" style:--bone-h="32px"></i>
			</div>
			<i class="bone" data-shape="block" style:--bone-h="5.5em"></i>
			<div class="bench">
				<i class="bone plot" data-shape="block"></i>
				<div class="heap">
					{#each [4, 6, 3, 5, 7, 3, 4, 6, 5, 3, 4, 8, 5, 4] as w, i (i)}
						<i class="bone" data-shape="block" style:--bone-w="{w * 0.7}em" style:--bone-h="28px"
						></i>
					{/each}
				</div>
			</div>
		</div>
	{/snippet}
	<PoetryRoom />
</RoomShell>

<style>
	.wait {
		display: grid;
		gap: 12px;
		container-type: inline-size;
	}

	.pick,
	.heap {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-content: start;
	}

	.bench {
		display: grid;
		gap: 12px;
	}

	.plot {
		--bone-h: auto;
		aspect-ratio: 4 / 3;
	}

	@container (min-width: 820px) {
		.bench {
			grid-template-columns: 3fr 2fr;
		}
	}
</style>
