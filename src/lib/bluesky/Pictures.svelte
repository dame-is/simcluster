<script lang="ts">
	import { tick } from 'svelte';
	import WarningPicker from '#lib/labels/WarningPicker.svelte';
	import { MAX_ALT } from './images.ts';
	import type { PostState } from './post-state.svelte.ts';

	/**
	 * A post's pictures: each with its description (alt text) and a button to
	 * take it out, and content warnings for them. In an edit, only the
	 * descriptions can change.
	 */
	let {
		post,
		editing = false,
		disabled = false
	}: { post: PostState; editing?: boolean; disabled?: boolean } = $props();

	const uid = $props.id();

	/** The picture whose description is open. */
	let describing = $state<number | null>(null);
	let area = $state<HTMLTextAreaElement>();

	const open = $derived(post.pictures.find((p) => p.id === describing) ?? null);
	const openIndex = $derived(open ? post.pictures.indexOf(open) : -1);
	const undescribed = $derived(post.pictures.filter((p) => !p.alt.trim()).length);

	async function describe(id: number) {
		describing = describing === id ? null : id;
		if (describing === null) return;
		await tick();
		area?.focus();
	}
</script>

{#if post.pictures.length || post.preparing}
	<div class="pictures">
		<ul class="tray" aria-label="Pictures">
			{#each post.pictures as picture, i (picture.id)}
				<li class="pic" data-open={describing === picture.id || undefined}>
					{#if picture.url}
						<img src={picture.url} alt="" />
					{:else}
						<span class="pic-none small muted">Picture {i + 1}</span>
					{/if}
					<button
						class="alt"
						type="button"
						data-done={!!picture.alt.trim() || undefined}
						aria-expanded={describing === picture.id}
						aria-controls="{uid}-describe"
						{disabled}
						onclick={() => describe(picture.id)}
					>
						ALT<span class="sr-only">
							: {picture.alt.trim() ? 'change' : 'add'} the description of picture {i + 1}
						</span>
					</button>
					{#if !editing}
						<button
							class="out"
							type="button"
							{disabled}
							onclick={() => {
								if (describing === picture.id) describing = null;
								post.remove(picture.id);
							}}
						>
							<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.8" />
							</svg>
							<span class="sr-only">Take out picture {i + 1}</span>
						</button>
					{/if}
				</li>
			{/each}
			{#each { length: post.preparing } as _, i (i)}
				<li class="pic preparing" aria-label="Getting a picture ready"></li>
			{/each}
		</ul>

		{#if open}
			<div class="describe" id="{uid}-describe">
				<label class="small strong" for="{uid}-alt">Describe picture {openIndex + 1}</label>
				<textarea
					id="{uid}-alt"
					class="field"
					bind:this={area}
					bind:value={open.alt}
					rows="3"
					maxlength={MAX_ALT}
					placeholder="What’s in it, for people who can’t see it"
					{disabled}
					onkeydown={(event) => {
						if (event.key === 'Escape') {
							event.preventDefault();
							event.stopPropagation();
							describing = null;
						}
					}}></textarea>
				<div class="describe-foot">
					<span class="mono small muted">{open.alt.length}/{MAX_ALT}</span>
					<button class="btn" data-size="small" type="button" onclick={() => (describing = null)}>
						Done
					</button>
				</div>
			</div>
		{:else if undescribed && !post.preparing}
			<p class="small muted">
				{undescribed === 1 && post.pictures.length === 1
					? 'The picture has no description yet.'
					: `${undescribed} of the pictures have no description yet.`}
				Press ALT to add one, for people using screen readers.
			</p>
		{/if}

		{#if !editing && post.pictures.length}
			<WarningPicker bind:labels={post.labels} what="these pictures" {disabled} />
		{/if}
	</div>
{/if}

<style>
	.pictures {
		display: grid;
		gap: 10px;
	}

	.tray {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
	}

	.pic {
		position: relative;
		aspect-ratio: 1;
		overflow: hidden;
		background: var(--bg-tertiary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.pic[data-open] {
		outline: 2px solid var(--text-accent);
		outline-offset: 1px;
	}

	.pic img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.pic-none {
		display: grid;
		place-items: center;
		height: 100%;
		padding: 4px;
		text-align: center;
	}

	.preparing {
		animation: wait 1.2s var(--ease-soft) infinite alternate;
	}

	@keyframes wait {
		to {
			opacity: 0.45;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.preparing {
			animation: none;
		}
	}

	/* Over a photo, whatever the palette: white on a dark veil. */
	.alt,
	.out {
		position: absolute;
		display: grid;
		place-items: center;
		min-height: 28px;
		color: #fff;
		background: rgb(0 0 0 / 0.66);
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.alt {
		display: flex;
		align-items: center;
		left: 4px;
		bottom: 4px;
		padding: 0 7px;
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
		width: 28px;
	}

	.alt:focus-visible,
	.out:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 1px;
	}

	.describe {
		display: grid;
		gap: 6px;
	}

	.strong {
		font-weight: 600;
	}

	.describe textarea {
		resize: vertical;
		min-height: 4.5em;
	}

	.describe-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	@media (max-width: 760px) {
		.tray {
			gap: 6px;
		}
	}
</style>
