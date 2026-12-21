<!--
  The ledger on the map's live layer: the latest interactions, told by
  community and never by account ("A liked B"), with interactions in a row
  of the same kind between the same two communities folded into one line
  ("A liked B ×3"). The communities are always the map's broadest, so no line
  is about a handful of people, whatever split the map is drawn at.

  It sits in the map's bottom-left corner, newest at the foot, the older
  lines fainter above. The pointer passes through it to the dots under it.
  It is for the eye only: the panel beside the map lists the same
  interactions, by account, for a screen reader.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import { DAY_KIND_WORDS } from '#lib/map/networkDays.ts';
	import { agoShort, type LedgerLine } from '#lib/map/live.ts';

	let {
		lines,
		names,
		colors,
		now
	}: {
		/** Oldest first (ledgerLines in live.ts). */
		lines: readonly LedgerLine[];
		/** Each community's name, at the map's broadest. */
		names: readonly string[];
		/** Each one's colour, where the map is coloured by community; otherwise none is shown. */
		colors?: readonly string[];
		now: number;
	} = $props();

	/** Older lines grow fainter, so the eye lands on the newest. */
	const faintness = (i: number) => Math.max(0.35, 1 - (lines.length - 1 - i) * 0.13);
</script>

{#snippet group(c: number)}
	<span class="nx-ledger-group">
		{#if colors}
			<i class="nx-swatch" style:background={colors[c]}></i>
		{/if}
		{names[c] ?? '?'}
	</span>
{/snippet}

{#if lines.length}
	<div class="nx-ledger" aria-hidden="true">
		<span class="nx-ledger-head">By community</span>
		<ol>
			{#each lines as line, i (line.key)}
				<li style:opacity={faintness(i)}>
					{@render group(line.from)}
					<span class="nx-ledger-did">{DAY_KIND_WORDS[line.kind].did}</span>
					{@render group(line.to)}
					{#if line.count > 1}
						<span class="nx-ledger-n">×{fmt(line.count)}</span>
					{/if}
					<span class="nx-ledger-ago">{agoShort(now - line.heard)}</span>
				</li>
			{/each}
		</ol>
	</div>
{/if}
