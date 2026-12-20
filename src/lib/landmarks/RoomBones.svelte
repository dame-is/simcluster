<!--
  What stands in for a landmark's room while its file is read: a few lines of
  what it is, a row of its numbers, and a heading over something large, which
  is roughly how each of the three is laid out.
-->
<div class="wait">
	<p class="lede">
		<i class="bone"></i>
		<i class="bone" style:--bone-w="64%"></i>
	</p>
	<div class="tiles">
		{#each [3.5, 4.5, 6, 5] as w, i (i)}
			<div class="tile card">
				<i class="bone small" style:--bone-w="{w}em"></i>
				<i class="bone figure" style:--bone-w="2.6em"></i>
				<i class="bone small" style:--bone-w="78%"></i>
			</div>
		{/each}
	</div>
	<div class="block">
		<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
		<h3><i class="bone" style:--bone-w="11em"></i></h3>
		<i class="bone" data-shape="block" style:--bone-h="220px"></i>
	</div>
</div>

<style>
	.wait {
		display: grid;
		gap: var(--cell);
	}

	.lede {
		max-width: 62ch;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 5), 1fr));
		gap: var(--u);
	}

	.tile {
		display: grid;
		gap: 2px;
		padding: 14px 16px;
	}

	.figure {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.block {
		display: grid;
		gap: 14px;
	}
</style>
