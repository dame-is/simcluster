<script lang="ts">
	import { untrack } from 'svelte';
	import { fetchCard, type Card } from '#lib/bluesky/remote.ts';
	import { hostOf, safeUrl } from '#lib/data/text.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import { people } from '#lib/talk/people.svelte.ts';
	import { fits, hasSubstance, LIMITS, postRecord } from './community.ts';
	import PicturePicker, { type Chosen } from './PicturePicker.svelte';
	import type { RedthatSpace } from './space.svelte.ts';

	/**
	 * A new post in the community: a title, with a link or some words or
	 * both, and a topic and pictures for whoever wants them. A title alone
	 * can't be posted, or one with only pictures, since the list shows how
	 * many pictures there are and not the pictures. A link gets the title
	 * and description of the page it goes to, when they can be had (from
	 * Cardyb, as a Bluesky post does), and its title fills the post's if that
	 * is still empty. A post with pictures shares those and leaves the link
	 * to its words: a redth.at post shares one thing.
	 */
	let {
		space,
		topics,
		topic = null,
		posted
	}: {
		space: RedthatSpace;
		/** The topics the group has set out, to file it under. */
		topics: readonly string[];
		/** The topic picked in the list, to start with. */
		topic?: string | null;
		/** Called with the new post's id once it is saved. */
		posted: (id: string) => void;
	} = $props();

	const uid = $props.id();
	let title = $state('');
	let link = $state('');
	let text = $state('');
	let chosenTopic = $state('');
	let pictures = $state<Chosen[]>([]);
	let warnings = $state<string[]>([]);
	let picker = $state<ReturnType<typeof PicturePicker>>();
	let busy = $state(false);
	let problem = $state<string | null>(null);

	// The topic picked in the list is where a new post goes, unless another is chosen.
	$effect(() => {
		const picked = topic;
		untrack(() => (chosenTopic = picked && topics.includes(picked) ? picked : ''));
	});

	/** The link typed, if it is a web address; a path on this site isn't one redth.at could follow. */
	const web = $derived.by(() => {
		const url = safeUrl(link);
		return url && !url.startsWith('/') ? url : null;
	});

	/* ── The card for the link ── */

	let card = $state<Card | null>(null);
	let carding = $state<string | null>(null);
	/** The link last looked at, so one with no card isn't asked about again and again. */
	let tried = '';

	$effect(() => {
		const url = web;
		if (!url) {
			tried = '';
			untrack(() => (card = null));
			return;
		}
		if (url === tried) return;
		const ask = new AbortController();
		const timer = setTimeout(() => {
			tried = url;
			carding = url;
			void fetchCard(url, ask.signal)
				.then((got) => {
					if (ask.signal.aborted) return;
					card = got;
					if (got?.title && !untrack(() => title).trim()) title = got.title.slice(0, LIMITS.title);
				})
				.catch(() => {
					if (!ask.signal.aborted) card = null;
				})
				.finally(() => {
					if (carding === url) carding = null;
				});
		}, 500);
		return () => {
			clearTimeout(timer);
			ask.abort();
		};
	});

	const titleFits = $derived(fits(title, LIMITS.title));
	const textFits = $derived(fits(text, LIMITS.post));
	const linkBad = $derived(link.trim() !== '' && !web);
	/** Whether there is anything under the title yet. */
	const bare = $derived(!hasSubstance({ text, link: web }));
	const ready = $derived(!!title.trim() && !bare && titleFits && textFits && !linkBad && !busy);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!ready) return;
		busy = true;
		problem = null;
		try {
			const uploaded = pictures.length ? await picker?.upload(space) : [];
			if (!uploaded) {
				problem = space.error ?? 'A picture didn’t upload. Try again in a moment.';
				space.dismiss();
				return;
			}
			const hasCard = web && card?.uri === web;
			const record = postRecord({
				title,
				// A post with pictures can't share the link as well, so the link goes in its words.
				text: uploaded.length && web ? [web, text.trim()].filter(Boolean).join('\n\n') : text,
				members: people.byHandle,
				link: web
					? {
							uri: web,
							title: hasCard ? card?.title : undefined,
							description: hasCard ? card?.description : undefined
						}
					: null,
				topic: chosenTopic || null,
				pictures: uploaded,
				warnings
			});
			const written = await space.write(record);
			if (!written) {
				problem = space.error ?? 'That didn’t save. Try again in a moment.';
				space.dismiss();
				return;
			}
			void space.voteUp(written);
			title = link = text = '';
			card = null;
			tried = '';
			picker?.clear();
			posted(written.id);
		} finally {
			busy = false;
		}
	}
</script>

<form class="post-form" onsubmit={submit}>
	<div class="field-row">
		<label class="label" for="{uid}-title">Title</label>
		<input
			id="{uid}-title"
			class="field"
			maxlength={LIMITS.title * 2}
			required
			aria-invalid={!titleFits}
			bind:value={title}
		/>
		{#if !titleFits}<span class="small bad">That’s longer than redth.at takes.</span>{/if}
	</div>

	<div class="either" role="group" aria-labelledby="{uid}-either">
		<p class="small muted" id="{uid}-either">Then a link, some words, or both.</p>
		<div class="field-row">
			<label class="label" for="{uid}-link">Link</label>
			<input
				id="{uid}-link"
				class="field"
				type="url"
				inputmode="url"
				placeholder="https://…"
				maxlength="2048"
				aria-invalid={linkBad}
				bind:value={link}
			/>
			{#if linkBad}
				<span class="small bad">That isn’t a web address.</span>
			{:else if web && carding === web}
				<span class="small muted">Looking at {hostOf(web)}…</span>
			{:else if web && card?.uri === web}
				<span class="card-peek small">
					<strong>{card.title || hostOf(web)}</strong>
					{#if card.description}<span class="muted">{card.description}</span>{/if}
				</span>
			{/if}
		</div>

		<div class="field-row">
			<label class="label" for="{uid}-text">Words</label>
			<MentionField id="{uid}-text" rows={5} maxlength={LIMITS.post} bind:value={text} />
			{#if !textFits}<span class="small bad">That’s longer than redth.at takes.</span>{/if}
		</div>
	</div>

	{#if topics.length}
		<div class="field-row">
			<label class="label" for="{uid}-topic">Topic</label>
			<select id="{uid}-topic" class="field" bind:value={chosenTopic}>
				<option value="">None</option>
				{#each topics as name (name)}
					<option value={name}>{name}</option>
				{/each}
			</select>
		</div>
	{/if}

	<PicturePicker
		id="{uid}-pics"
		max={LIMITS.postPictures}
		bind:this={picker}
		bind:chosen={pictures}
		bind:warnings
	>
		{#if pictures.length && bare}
			<p class="small muted">Pictures need a link or some words with them.</p>
		{:else if pictures.length && web}
			<p class="small muted">With pictures, the link goes at the top of the words.</p>
		{/if}
		{#if problem}<p class="small bad" role="alert">{problem}</p>{/if}

		{#snippet send()}
			<button class="btn" data-kind="primary" type="submit" disabled={!ready}>
				{busy ? (pictures.length ? 'Uploading…' : 'Posting…') : 'Post'}
			</button>
		{/snippet}
	</PicturePicker>
</form>

<style>
	.post-form {
		display: grid;
		gap: 14px;
		justify-items: start;
	}

	.either {
		display: grid;
		gap: 14px;
		width: 100%;
	}

	/* The line over the two is nearer to them than they are to each other. */
	.either > p {
		margin-bottom: -6px;
	}

	.field-row {
		display: grid;
		gap: 4px;
		width: 100%;
	}

	.field-row .label {
		margin: 0;
	}

	.field-row .field {
		width: 100%;
	}

	.card-peek {
		display: grid;
		gap: 2px;
		padding: 8px 10px;
		overflow-wrap: anywhere;
		background: var(--bg-secondary);
		border-radius: var(--radius-control);
	}

	.card-peek .muted {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.bad {
		margin: 0;
		color: var(--danger);
	}
</style>
