<script lang="ts">
	import { tick } from 'svelte';
	import { MAX_ALT } from '#lib/bluesky/images.ts';
	import WarningPicker from '#lib/labels/WarningPicker.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import type { Chosen, Tray } from './tray.svelte.ts';

	/**
	 * Over the box in a channel (./Channel.svelte), the pictures chosen to go
	 * with the line being written (./tray.svelte.ts): each as a small square
	 * with a button to say what it shows and one to take it out, and under
	 * them a content warning to put on them (src/lib/labels). They are shown
	 * as they are when writing a post on redth.at
	 * (src/lib/redthat/PicturePicker.svelte).
	 */
	let { id, tray }: { id: string; tray: Tray } = $props();

	/** The picture whose description is open, by its key. */
	let describing = $state<number | null>(null);
	let area = $state<HTMLTextAreaElement>();
	const open = $derived(tray.chosen.find((p) => p.key === describing) ?? null);
	const undescribed = $derived(tray.chosen.filter((p) => !p.alt.trim()).length);

	async function describe(picture: Chosen) {
		describing = describing === picture.key ? null : picture.key;
		if (describing === null) return;
		await tick();
		area?.focus();
	}
</script>

{#if tray.chosen.length || tray.reading}
	<div class="tray" data-sending={tray.sending || undefined} in:fold out:fold>
		<ul aria-label="Pictures to go with the line">
			{#each tray.chosen as picture, i (picture.key)}
				<li class="pic" data-open={describing === picture.key || undefined}>
					<img src={picture.preview} alt={picture.alt} />
					<button
						class="alt"
						type="button"
						data-done={!!picture.alt.trim() || undefined}
						aria-expanded={describing === picture.key}
						aria-controls="{id}-describe"
						disabled={tray.sending}
						onclick={() => describe(picture)}
					>
						ALT<span class="sr-only">
							: {picture.alt.trim() ? 'change' : 'add'} the description of picture {i + 1}
						</span>
					</button>
					<button
						class="out"
						type="button"
						title="Take it out"
						disabled={tray.sending}
						onclick={() => tray.drop(picture)}
					>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.8" />
						</svg>
						<span class="sr-only">Take out picture {i + 1}</span>
					</button>
				</li>
			{/each}
			{#each { length: tray.reading } as _, i (i)}
				<li class="pic waiting" aria-label="Getting a picture ready"></li>
			{/each}
		</ul>

		{#if tray.sending}
			<p class="small muted" role="status">
				Sending {tray.chosen.length > 1 ? 'the pictures' : 'the picture'}…
			</p>
		{:else}
			{#if open}
				<div class="describe" id="{id}-describe">
					<label class="label" for="{id}-alt">
						What {tray.chosen.length > 1
							? `picture ${tray.chosen.indexOf(open) + 1}`
							: 'the picture'} shows
					</label>
					<button
						class="btn"
						data-size="small"
						data-kind="quiet"
						type="button"
						onclick={() => (describing = null)}
					>
						Done
					</button>
					<textarea
						id="{id}-alt"
						class="field"
						bind:this={area}
						value={open.alt}
						oninput={(event) => tray.describe(open, event.currentTarget.value)}
						rows="2"
						maxlength={MAX_ALT}
						placeholder="For anyone who can’t see it"
						onkeydown={(event) => {
							if (event.key !== 'Escape') return;
							event.preventDefault();
							event.stopPropagation();
							describing = null;
						}}></textarea>
				</div>
			{:else if undescribed && !tray.reading}
				<p class="small muted">
					Press ALT to say what a picture shows, for anyone who can’t see it.
				</p>
			{/if}
			{#if tray.chosen.length}
				<WarningPicker
					bind:labels={() => tray.warnings, (labels) => (tray.warnings = labels)}
					what={tray.chosen.length > 1 ? 'these pictures' : 'this picture'}
				>
					<p class="small muted">
						It covers {tray.chosen.length > 1 ? 'them' : 'it'} in the chat until someone chooses to look.
					</p>
				</WarningPicker>
			{/if}
		{/if}
	</div>
{/if}
{#if tray.problem}<p class="small bad" role="alert" in:fold out:fold>{tray.problem}</p>{/if}

<style>
	.tray {
		display: grid;
		gap: 8px;
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.pic {
		position: relative;
		flex: none;
		width: 84px;
		aspect-ratio: 1;
		overflow: hidden;
		background: var(--bg-tertiary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.pic[data-open] {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	/* On their way: greyed, as a line is until the member's server has it. */
	.tray[data-sending] .pic {
		opacity: 0.55;
	}

	.pic img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.waiting {
		animation: wait 1.2s var(--ease-soft) infinite alternate;
	}

	@keyframes wait {
		to {
			opacity: 0.45;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.waiting {
			animation: none;
		}
	}

	/* Over a picture, whatever the palette: white on a dark veil. */
	.alt,
	.out {
		position: absolute;
		display: grid;
		place-items: center;
		min-height: 26px;
		color: #fff;
		background: rgb(0 0 0 / 0.66);
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.alt {
		display: flex;
		bottom: 4px;
		left: 4px;
		padding: 0 6px;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
	}

	.alt:not([data-done])::after {
		content: '+';
		margin-left: 1px;
	}

	.alt[data-done] {
		color: #000;
		background: rgb(255 255 255 / 0.88);
	}

	.out {
		top: 4px;
		right: 4px;
		width: 26px;
	}

	:is(.alt, .out):disabled {
		cursor: default;
		opacity: 0;
	}

	.alt:focus-visible,
	.out:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 1px;
	}

	/* Done is at the end of the label's row, away from the button that sends the line. */
	.describe {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 2px 8px;
	}

	.describe textarea {
		grid-column: 1 / -1;
	}

	.describe .label {
		margin: 0;
	}

	p {
		margin: 0;
	}

	.bad {
		color: var(--danger);
	}

	@media (max-width: 760px) {
		.pic {
			width: 72px;
		}

		.alt,
		.out {
			min-height: 30px;
		}

		.out {
			width: 30px;
		}
	}
</style>
