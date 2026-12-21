<script lang="ts" module>
	import type { Prepared } from '#lib/bluesky/images.ts';

	/** A picture chosen for a post or comment, made small enough to post, and what it shows in words. */
	export type Chosen = { key: number; prepared: Prepared; preview: string; alt: string };
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import { MAX_ALT, prepareImage } from '#lib/bluesky/images.ts';
	import type { PictureInput } from './community.ts';
	import type { RedthatSpace } from './space.svelte.ts';

	/**
	 * Pictures to go with a post or comment: chosen from the device, made
	 * small enough to post (#lib/bluesky/images.ts), each with a line saying
	 * what it shows for anyone who can't see it. They are uploaded to the
	 * member's own server only when the post is sent (`upload`).
	 */
	let {
		id,
		max,
		chosen = $bindable([])
	}: {
		id: string;
		/** How many redthat takes: eight on a post, four on a comment. */
		max: number;
		chosen?: Chosen[];
	} = $props();

	let key = 0;
	let reading = $state(false);
	let problem = $state<string | null>(null);
	let input = $state<HTMLInputElement>();

	async function choose(event: Event) {
		const files = [...((event.currentTarget as HTMLInputElement).files ?? [])];
		if (input) input.value = '';
		if (!files.length) return;
		problem = null;
		const room = max - chosen.length;
		if (files.length > room)
			problem = `Only ${max} pictures can go with this, so the first ${room} were taken.`;
		reading = true;
		try {
			for (const file of files.slice(0, Math.max(0, room))) {
				try {
					const prepared = await prepareImage(file);
					chosen = [
						...chosen,
						{ key: key++, prepared, preview: URL.createObjectURL(prepared.blob), alt: '' }
					];
				} catch (e) {
					problem = e instanceof Error ? e.message : 'That picture couldn’t be read.';
				}
			}
		} finally {
			reading = false;
		}
	}

	function drop(picture: Chosen) {
		URL.revokeObjectURL(picture.preview);
		chosen = chosen.filter((p) => p !== picture);
	}

	onDestroy(() => {
		for (const picture of chosen) URL.revokeObjectURL(picture.preview);
	});

	/**
	 * Upload the pictures chosen, as the record takes them; null, with the
	 * reason on the community, if one didn't upload.
	 */
	export async function upload(space: RedthatSpace): Promise<PictureInput[] | null> {
		const out: PictureInput[] = [];
		for (const { prepared, alt } of chosen) {
			const blob = await space.upload(prepared.blob);
			if (!blob) return null;
			out.push({ blob, alt, width: prepared.width, height: prepared.height });
		}
		return out;
	}

	/** Let the pictures go, once what they went with is sent. */
	export function clear() {
		for (const picture of chosen) URL.revokeObjectURL(picture.preview);
		chosen = [];
		problem = null;
	}
</script>

<div class="picker">
	{#if chosen.length}
		<ul class="chosen">
			{#each chosen as picture, i (picture.key)}
				<li>
					<img src={picture.preview} alt="" />
					<div class="about">
						<label class="label small" for="{id}-alt-{picture.key}">
							What picture {i + 1} shows
						</label>
						<textarea
							id="{id}-alt-{picture.key}"
							class="field"
							rows="2"
							maxlength={MAX_ALT}
							placeholder="For anyone who can’t see it"
							bind:value={picture.alt}></textarea>
					</div>
					<button
						class="btn"
						data-size="small"
						data-kind="quiet"
						type="button"
						onclick={() => drop(picture)}
					>
						Remove<span class="sr-only"> picture {i + 1}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if chosen.length < max}
		<label class="btn add" data-size="small" for="{id}-file">
			{reading ? 'Reading…' : chosen.length ? 'Add another picture' : 'Add pictures'}
		</label>
		<input
			bind:this={input}
			id="{id}-file"
			class="sr-only"
			type="file"
			accept="image/*"
			multiple
			disabled={reading}
			onchange={choose}
		/>
	{/if}
	{#if problem}<p class="small bad" role="alert">{problem}</p>{/if}
</div>

<style>
	.picker {
		display: grid;
		gap: 8px;
		justify-items: start;
		width: 100%;
	}

	.chosen {
		display: grid;
		gap: 10px;
		width: 100%;
	}

	.chosen li {
		display: grid;
		grid-template-columns: 72px minmax(0, 1fr) auto;
		align-items: start;
		gap: 10px;
	}

	.chosen img {
		width: 72px;
		height: 72px;
		object-fit: cover;
		border-radius: var(--radius-control);
	}

	.about {
		display: grid;
		gap: 4px;
	}

	.about .label {
		margin: 0;
	}

	.about .field {
		width: 100%;
	}

	.add {
		cursor: pointer;
	}

	/* The button reads as pressed by the keyboard when the hidden input under it has the focus. */
	.picker:has(input:focus-visible) .add {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.bad {
		margin: 0;
		color: var(--danger);
	}
</style>
