<!--
  What stands in for the panel beside the map while what it describes is
  read: a title and a few lines, then two lists of rows with a bar under
  each, as the overview has. The Map room shows it while the graph is read,
  and the explorer while an interaction layer is.
-->
<div class="nx-about">
	<p class="title"><i class="bone" style:--bone-w="6.5em"></i></p>
	<p class="nx-text">
		<i class="bone"></i>
		<i class="bone"></i>
		<i class="bone" style:--bone-w="92%"></i>
		<i class="bone" style:--bone-w="64%"></i>
	</p>
	<p class="mono nx-count"><i class="bone" style:--bone-w="min(100%, 21em)"></i></p>
</div>

{#each [[62, 70, 54], [48, 40, 52]] as rows, at (at)}
	<div class="group">
		<p class="mono label"><i class="bone" style:--bone-w="{at ? 6 : 7.5}em"></i></p>
		{#each rows as w, i (i)}
			<div class="row">
				<i class="bone" data-shape="disc" style:--bone-s="{at ? 10 : 22}px"></i>
				<i class="bone" style:--bone-w="{w}%"></i>
				<i class="bone" style:--bone-w="1.8em"></i>
			</div>
			<i class="bone bar" data-shape="block" style:--bone-h="6px"></i>
			{#if !at}<i class="bone" style:--bone-w="{w + 14}%"></i>{/if}
		{/each}
	</div>
{/each}

<style>
	.title {
		margin-bottom: 4px;
		font-weight: 700;
	}

	.label {
		margin-bottom: 6px;
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.group {
		font-size: 0.875rem;
	}

	.row {
		display: flex;
		gap: 8px;
		align-items: center;
		margin-top: 10px;
	}

	/* The count, at the far end of its row. */
	.row .bone:last-child {
		margin-left: auto;
	}

	.bar {
		margin-block: 6px 4px;
	}
</style>
