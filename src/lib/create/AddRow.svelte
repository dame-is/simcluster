<!--
  The row at the foot of the rack on the music board in the Create room: a cap for
  each module the board offers (`OFFERED` in ./tape.ts), which puts one on
  the board, unfolded and ready to play. A voice is not offered, since its
  take is not saved with the tape. The board holds eight, and the row says so
  when it is full.
-->
<script lang="ts">
	import Glyph from './Glyph.svelte';
	import { studio } from './studio.svelte.ts';
	import { LIMITS, OFFERED } from './tape.ts';
</script>

<section class="add" aria-labelledby="cr-add">
	<h3 id="cr-add">Add a module</h3>
	{#if studio.full}
		<p class="small muted">
			The board holds {LIMITS.tracks}. Take one off to put another on.
		</p>
	{:else}
		<ul>
			{#each OFFERED as module (module.id)}
				<li>
					<button class="cr-cap" type="button" onclick={() => studio.add(module.id)}>
						<Glyph name={module.id} size={18} />
						<span class="words">
							<strong>{module.name}</strong>
							<span class="small muted">{module.about}</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.add {
		display: grid;
		gap: 10px;
		padding: 12px;
		border: var(--edge) dashed var(--plate-edge);
		border-radius: var(--radius-card);
	}

	/* Six caps, in rows of three, two or one, so that none is left by itself on a row. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: 10px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.cr-cap {
		justify-content: flex-start;
		width: 100%;
		min-height: 56px;
		padding: 8px 12px;
		text-align: left;
		white-space: normal;
	}

	.words {
		display: grid;
		gap: 3px;
		min-width: 0;
	}

	.words .small {
		font-weight: 400;
		line-height: 1.3;
	}
</style>
