<script lang="ts">
	import { tick } from 'svelte';
	import { SELF_LABELS } from '#lib/bluesky/embed.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import { bytes, type Album } from './album.ts';
	import {
		addProblem,
		albumProblem,
		ALT_CHARS,
		DESCRIPTION_BYTES,
		MAX_PHOTOS,
		TITLE_BYTES
	} from './draft.ts';
	import type { PhotoSpace } from './space.svelte.ts';

	/**
	 * Making an album in the Photos room: pick up to 20 photos, describe
	 * each for people who can't see it, give the album a title, and say if
	 * it needs a content warning. It becomes a gallery on Grain
	 * (./draft.ts). The page passes in the pool and is told the new album's
	 * id.
	 *
	 * Given `to`, one of the member's own albums, the same form adds photos
	 * to it instead: only the photos, as many as the album has room for,
	 * going after its last. The page is told the album's id once they are
	 * in, and `oncancel` puts the form away.
	 */
	let {
		space,
		to,
		onmade,
		oncancel
	}: {
		space: PhotoSpace;
		to?: Album;
		onmade: (id: string) => void;
		oncancel?: () => void;
	} = $props();

	const uid = $props.id();

	type Picked = { id: number; file: File; url: string; alt: string };

	let picked = $state<Picked[]>([]);
	let title = $state('');
	let description = $state('');
	let warnings = $state<string[]>([]);
	let warning = $state(false);
	let describing = $state<number | null>(null);
	let busy = $state(false);
	/** Whether the last album or photos went in, for the button's "Shared" or "Added". */
	let shared = $state(false);
	let uploaded = $state(0);
	let error = $state<string | null>(null);
	let input = $state<HTMLInputElement>();
	let area = $state<HTMLTextAreaElement>();
	let next = 0;

	const open = $derived(picked.find((p) => p.id === describing) ?? null);
	const openIndex = $derived(open ? picked.indexOf(open) : -1);
	const undescribed = $derived(picked.filter((p) => !p.alt.trim()).length);
	/** How many photos may be picked: 20, or what the album has room for. */
	const room = $derived(MAX_PHOTOS - (to?.photos.length ?? 0));
	const problem = $derived(
		to
			? addProblem(to.photos.length, picked.length)
			: albumProblem({ title, description, photos: picked.length })
	);
	const titleLeft = $derived(TITLE_BYTES - bytes(title.trim()));
	const descriptionLeft = $derived(DESCRIPTION_BYTES - bytes(description.trim()));

	const ADULT = SELF_LABELS.filter((l) => l.val !== 'graphic-media');
	const adult = $derived(warnings.find((w) => ADULT.some((a) => a.val === w)) ?? '');
	const graphic = $derived(warnings.includes('graphic-media'));
	const warningWords = $derived(
		warnings.map((val) => SELF_LABELS.find((l) => l.val === val)?.name ?? val).join(', ')
	);

	function pick(files: FileList | null) {
		error = null;
		const left = room - picked.length;
		const pictures = [...(files ?? [])].filter((file) => file.type.startsWith('image/'));
		if (pictures.length > left)
			error = to
				? `This album has room for ${room} more, so only the first ${left} were added.`
				: `An album holds ${MAX_PHOTOS} photos at most, so only the first ${left} were added.`;
		for (const file of pictures.slice(0, Math.max(0, left)))
			picked.push({ id: next++, file, url: URL.createObjectURL(file), alt: '' });
		if (input) input.value = '';
	}

	function drop(id: number) {
		const one = picked.find((p) => p.id === id);
		if (one) URL.revokeObjectURL(one.url);
		if (describing === id) describing = null;
		picked = picked.filter((p) => p.id !== id);
	}

	function move(id: number, by: number) {
		const at = picked.findIndex((p) => p.id === id);
		const there = at + by;
		if (at < 0 || there < 0 || there >= picked.length) return;
		const list = [...picked];
		[list[at], list[there]] = [list[there], list[at]];
		picked = list;
	}

	async function describe(id: number) {
		describing = describing === id ? null : id;
		if (describing === null) return;
		await tick();
		area?.focus();
	}

	function setAdult(val: string) {
		warnings = [...(val ? [val] : []), ...(graphic ? ['graphic-media'] : [])];
	}

	function setGraphic(on: boolean) {
		warnings = [...(adult ? [adult] : []), ...(on ? ['graphic-media'] : [])];
	}

	function reset() {
		for (const one of picked) URL.revokeObjectURL(one.url);
		picked = [];
		title = description = '';
		warnings = [];
		warning = false;
		describing = null;
	}

	// What was picked is let go when the form goes.
	$effect(() => () => {
		for (const one of picked) URL.revokeObjectURL(one.url);
	});

	async function share(event: SubmitEvent) {
		event.preventDefault();
		if (busy || problem) return;
		busy = true;
		shared = false;
		uploaded = 0;
		error = null;
		const photos = picked.map(({ file, alt }) => ({ file, alt }));
		const progress = (done: number) => (uploaded = done);
		const id = to
			? (await space.addPhotos(to, photos, progress)) && to.id
			: await space.createAlbum({ title, description, warnings, photos }, progress);
		busy = false;
		shared = !!id;
		if (!id) {
			error = space.error ?? 'That didn’t save. Try again in a moment.';
			space.dismiss();
			return;
		}
		reset();
		onmade(id);
	}
</script>

<form onsubmit={share}>
	<div class="photos">
		<span class="label">Photos</span>
		{#if picked.length}
			<ul class="tray" aria-label="Photos picked">
				{#each picked as one, i (one.id)}
					<li class="pic" data-open={describing === one.id || undefined}>
						<img src={one.url} alt="" />
						<button
							class="alt"
							type="button"
							data-done={!!one.alt.trim() || undefined}
							aria-expanded={describing === one.id}
							aria-controls="{uid}-describe"
							disabled={busy}
							onclick={() => describe(one.id)}
						>
							ALT<span class="sr-only">
								: {one.alt.trim() ? 'change' : 'add'} the description of photo {i + 1}
							</span>
						</button>
						<button class="out" type="button" disabled={busy} onclick={() => drop(one.id)}>
							<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.8" />
							</svg>
							<span class="sr-only">Take out photo {i + 1}</span>
						</button>
						{#if i > 0}
							<button
								class="earlier"
								type="button"
								disabled={busy}
								onclick={() => move(one.id, -1)}
							>
								<span aria-hidden="true">←</span>
								<span class="sr-only">Move photo {i + 1} earlier</span>
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<div class="row">
			<input
				id="{uid}-files"
				class="sr-only"
				type="file"
				accept="image/*"
				multiple
				disabled={busy || picked.length >= room}
				bind:this={input}
				onchange={(event) => pick(event.currentTarget.files)}
			/>
			<label
				class="btn"
				data-size="small"
				for="{uid}-files"
				aria-disabled={busy || picked.length >= room || undefined}
			>
				{picked.length ? (to ? 'Pick more' : 'Add more photos') : 'Pick photos'}
			</label>
			{#if picked.length}
				<span class="mono count">{picked.length} of {room}</span>
			{:else if to}
				<span class="small muted">Room for {room} more</span>
			{:else}
				<span class="small muted">Up to {MAX_PHOTOS}</span>
			{/if}
		</div>

		{#if open}
			<div class="describe" id="{uid}-describe">
				<label class="small strong" for="{uid}-alt">Describe photo {openIndex + 1}</label>
				<textarea
					id="{uid}-alt"
					class="field"
					bind:this={area}
					bind:value={open.alt}
					rows="3"
					maxlength={ALT_CHARS}
					placeholder="What’s in it, for people who can’t see it"
					disabled={busy}
					onkeydown={(event) => {
						if (event.key === 'Escape') {
							event.preventDefault();
							event.stopPropagation();
							describing = null;
						}
					}}></textarea>
				<div class="describe-foot">
					<span class="mono small muted">{open.alt.length}/{ALT_CHARS}</span>
					<button class="btn" data-size="small" type="button" onclick={() => (describing = null)}>
						Done
					</button>
				</div>
			</div>
		{:else if undescribed}
			<p class="small muted">
				{undescribed > 1
					? `${undescribed} of the photos have no description yet.`
					: picked.length === 1
						? 'The photo has no description yet.'
						: 'One of the photos has no description yet.'}
				Press ALT to add one, for people using screen readers.
			</p>
		{/if}
	</div>

	{#if !to}
		<div>
			<label class="label" for="{uid}-title">Title</label>
			<input
				id="{uid}-title"
				class="field"
				placeholder="Saturday at the lake"
				bind:value={title}
				disabled={busy}
				required
			/>
			{#if titleLeft < 20}
				<span class="mono count" data-over={titleLeft < 0 || undefined}>{titleLeft}</span>
			{/if}
		</div>

		<div>
			<label class="label" for="{uid}-description">About it (if you like)</label>
			<textarea
				id="{uid}-description"
				class="field"
				rows="3"
				bind:value={description}
				disabled={busy}></textarea>
			{#if descriptionLeft < 100}
				<span class="mono count" data-over={descriptionLeft < 0 || undefined}>
					{descriptionLeft}
				</span>
			{/if}
		</div>

		<div class="warn">
			<button
				class="link-btn small"
				type="button"
				aria-expanded={warning}
				aria-controls="{uid}-warning"
				disabled={busy}
				onclick={() => (warning = !warning)}
			>
				{warnings.length ? `Content warning: ${warningWords}` : 'Add a content warning'}
			</button>
			{#if warning}
				<fieldset class="warn-set" id="{uid}-warning" disabled={busy}>
					<legend class="sr-only">Content warnings for this album</legend>
					<label class="small" for="{uid}-adult">Adult content</label>
					<select
						id="{uid}-adult"
						class="field"
						value={adult}
						onchange={(event) => setAdult(event.currentTarget.value)}
					>
						<option value="">None</option>
						{#each ADULT as label (label.val)}
							<option value={label.val}>{label.name}</option>
						{/each}
					</select>
					<label class="check small">
						<input
							type="checkbox"
							checked={graphic}
							onchange={(event) => setGraphic(event.currentTarget.checked)}
						/>
						Graphic media
					</label>
				</fieldset>
			{/if}
		</div>
	{/if}

	{#if error}<p class="notice" role="alert"><span>{error}</span></p>{/if}
	<div class="send">
		<BusyButton
			label={to ? 'Add to the album' : 'Share the album'}
			doing={uploaded < picked.length
				? `Uploading ${uploaded + 1} of ${picked.length}`
				: to
					? 'Adding'
					: 'Sharing'}
			done={to ? 'Added' : 'Shared'}
			{busy}
			ok={shared}
			data-kind="primary"
			type="submit"
			disabled={!!problem}
		/>
		{#if oncancel}
			<button class="btn" data-kind="quiet" type="button" disabled={busy} onclick={oncancel}>
				Cancel
			</button>
		{/if}
	</div>
	{#if problem && (title || picked.length)}
		<p class="small muted">{problem}</p>
	{/if}
</form>

<style>
	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	form > div {
		display: grid;
		gap: 6px;
		width: 100%;
	}

	.photos {
		gap: 8px;
	}

	form > .send {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		width: auto;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
	}

	label.btn {
		cursor: pointer;
	}

	label.btn[aria-disabled] {
		opacity: 0.5;
		pointer-events: none;
	}

	input[type='file']:focus-visible + label {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	/* How much is left, once little is: as the status box counts it. */
	.count {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.count[data-over] {
		font-weight: 600;
		color: var(--danger);
	}

	.notice {
		display: flex;
		width: 100%;
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-primary);
		background: var(--danger-soft);
		border: 1px solid var(--danger-border);
		border-radius: var(--radius-control);
	}

	.tray {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		width: 100%;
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

	/* Over a photo, whatever the palette: white on a dark veil. */
	.alt,
	.out,
	.earlier {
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

	.earlier {
		top: 4px;
		left: 4px;
		width: 28px;
	}

	.alt:focus-visible,
	.out:focus-visible,
	.earlier:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 1px;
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

	.warn {
		gap: 8px;
	}

	.link-btn {
		justify-self: start;
		padding: 0;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
		text-align: left;
	}

	.link-btn:hover {
		text-decoration: underline;
	}

	.warn-set {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.warn-set select {
		width: auto;
		min-height: 32px;
		padding-block: 4px;
		font-size: 0.9rem;
	}

	.check {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		cursor: pointer;
	}

	.check input {
		width: 16px;
		height: 16px;
		margin: 0;
		accent-color: var(--text-accent);
	}

	@media (max-width: 760px) {
		.tray {
			gap: 6px;
		}
	}
</style>
