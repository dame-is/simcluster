<script lang="ts" module>
	import type { Prepared } from '#lib/bluesky/images.ts';

	/** A picture chosen for a post or comment, made small enough to post, and what it shows in words. */
	export type Chosen = { key: number; prepared: Prepared; preview: string; alt: string };
</script>

<script lang="ts">
	import { onDestroy, tick, type Snippet } from 'svelte';
	import { MAX_ALT, prepareImage } from '#lib/bluesky/images.ts';
	import WarningPicker from '#lib/labels/WarningPicker.svelte';
	import type { PictureInput } from './community.ts';
	import type { RedthatSpace } from './space.svelte.ts';

	/**
	 * The foot of the form for a post or comment: the pictures to go with it,
	 * and under them the button that adds one, with the button that sends the
	 * form (`send`) at the other end of its row. The pictures are chosen from
	 * the device, made small enough to post (#lib/bluesky/images.ts), and
	 * shown as squares, as they are when writing a Bluesky post
	 * (#lib/bluesky/Pictures.svelte): ALT opens a line to say what one shows
	 * for anyone who can't see it, and the cross takes it out. A content
	 * warning can go on them too, as on a Bluesky post. They are
	 * uploaded to the member's own server only when the post is sent
	 * (`upload`).
	 */
	let {
		id,
		max,
		chosen = $bindable([]),
		warnings = $bindable([]),
		children,
		send
	}: {
		id: string;
		/** How many redth.at takes: eight on a post, four on a comment. */
		max: number;
		chosen?: Chosen[];
		/** The content warnings chosen for them (src/lib/labels). */
		warnings?: string[];
		/** What the form has to say, between the pictures and the buttons. */
		children?: Snippet;
		/** The button that sends the form. */
		send: Snippet;
	} = $props();

	let key = 0;
	/** How many pictures are still being made ready. */
	let reading = $state(0);
	let problem = $state<string | null>(null);
	let input = $state<HTMLInputElement>();

	/** The picture whose description is open, by its key. */
	let describing = $state<number | null>(null);
	let area = $state<HTMLTextAreaElement>();
	const open = $derived(chosen.find((p) => p.key === describing) ?? null);
	const undescribed = $derived(chosen.filter((p) => !p.alt.trim()).length);

	async function describe(picture: Chosen) {
		describing = describing === picture.key ? null : picture.key;
		if (describing === null) return;
		await tick();
		area?.focus();
	}

	async function choose(event: Event) {
		const files = [...((event.currentTarget as HTMLInputElement).files ?? [])];
		if (input) input.value = '';
		if (!files.length) return;
		problem = null;
		const room = Math.max(0, max - chosen.length);
		if (files.length > room)
			problem = `Only ${max} pictures can go with this, so the first ${room} were taken.`;
		const taken = files.slice(0, room);
		reading = taken.length;
		for (const file of taken) {
			try {
				const prepared = await prepareImage(file);
				chosen = [
					...chosen,
					{ key: key++, prepared, preview: URL.createObjectURL(prepared.blob), alt: '' }
				];
			} catch (e) {
				problem = e instanceof Error ? e.message : 'That picture couldn’t be read.';
			} finally {
				reading -= 1;
			}
		}
	}

	function drop(picture: Chosen) {
		URL.revokeObjectURL(picture.preview);
		if (describing === picture.key) describing = null;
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
		warnings = [];
		describing = null;
		problem = null;
	}
</script>

<div class="picker">
	{#if chosen.length || reading}
		<ul class="tray" aria-label="Pictures to go with it">
			{#each chosen as picture, i (picture.key)}
				<li class="pic" data-open={describing === picture.key || undefined}>
					<img src={picture.preview} alt="" />
					<button
						class="alt"
						type="button"
						data-done={!!picture.alt.trim() || undefined}
						aria-expanded={describing === picture.key}
						aria-controls="{id}-describe"
						onclick={() => describe(picture)}
					>
						ALT<span class="sr-only">
							: {picture.alt.trim() ? 'change' : 'add'} the description of picture {i + 1}
						</span>
					</button>
					<button class="out" type="button" title="Take it out" onclick={() => drop(picture)}>
						<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
							<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.8" />
						</svg>
						<span class="sr-only">Take out picture {i + 1}</span>
					</button>
				</li>
			{/each}
			{#each { length: reading } as _, i (i)}
				<li class="pic waiting" aria-label="Getting a picture ready"></li>
			{/each}
		</ul>

		{#if open}
			<div class="describe" id="{id}-describe">
				<label class="label" for="{id}-alt">
					What {chosen.length > 1 ? `picture ${chosen.indexOf(open) + 1}` : 'the picture'} shows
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
					bind:value={open.alt}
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
		{:else if undescribed && !reading}
			<p class="small muted">Press ALT to say what a picture shows, for anyone who can’t see it.</p>
		{/if}
		{#if chosen.length}
			<WarningPicker
				bind:labels={warnings}
				what={chosen.length > 1 ? 'these pictures' : 'this picture'}
			>
				<p class="small muted">
					It covers them on this site. redth.at has no content warnings yet, so expect them to show
					uncovered there.
				</p>
			</WarningPicker>
		{/if}
	{/if}
	{#if problem}<p class="small bad" role="alert">{problem}</p>{/if}
	{@render children?.()}

	<div class="foot">
		{#if chosen.length < max}
			<label class="btn add" for="{id}-file" data-busy={!!reading || undefined}>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path
						d="M2.5 3h11v10h-11zM2.5 11l3.5-3.5 2.5 2.5 1.5-1.5 3.5 3.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				</svg>
				{chosen.length ? 'Add another' : 'Add pictures'}
			</label>
			<input
				bind:this={input}
				id="{id}-file"
				class="sr-only"
				type="file"
				accept="image/*"
				multiple
				disabled={!!reading}
				onchange={choose}
			/>
		{/if}
		<div class="send">{@render send()}</div>
	</div>
</div>

<style>
	.picker {
		display: grid;
		gap: 10px;
		width: 100%;
	}

	/* As many squares to a row as fit, none smaller than its two buttons need. */
	.tray {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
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
		bottom: 4px;
		left: 4px;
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

	/* Done is at the end of the label's row, away from the button that sends the form. */
	.describe {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 2px 8px;
	}

	.describe textarea {
		grid-column: 1 / -1;
	}

	.describe .btn {
		margin-right: -10px;
	}

	.describe .label {
		margin: 0;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.send {
		margin-left: auto;
	}

	.add[data-busy] {
		cursor: default;
		opacity: 0.45;
	}

	/* The button reads as pressed by the keyboard when the hidden input under it has the focus. */
	.foot:has(input:focus-visible) .add {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.bad {
		margin: 0;
		color: var(--danger);
	}
</style>
