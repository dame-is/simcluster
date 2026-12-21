<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Poem } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import ReactButton from '#lib/talk/ReactButton.svelte';
	import Reactions from '#lib/talk/Reactions.svelte';
	import { poemAnchor, poemHref } from '#lib/talk/spots.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { anisotaLink, rkeyOf } from './anisota.ts';
	import { toAnisota } from './anisota.svelte.ts';
	import { lookOf, poemPicture } from './picture.ts';
	import PoemFrame from './PoemFrame.svelte';
	import { sharePoem } from './share.ts';
	import { bskyLink } from './sources.ts';

	/**
	 * A poem on Post Poetry's wall: the poem, who made it and when, where
	 * its words came from, and what can be done with it. Anyone can react,
	 * copy its link or report it. The poet can put it on Anisota too, post
	 * it to Bluesky, or take it down; where they already have, it links to
	 * the copy and the post.
	 */
	let {
		poem,
		big = false,
		target = false
	}: {
		poem: Poem;
		/** Shown on its own, with its link. */
		big?: boolean;
		/** Just linked to, or just hung: tinted for a moment. */
		target?: boolean;
	} = $props();

	let frame = $state<HTMLElement>();

	const mine = $derived(!!store.me && poem.by.id === store.me.id);
	const what = $derived(poem.name ? `“${poem.name}”` : `the poem from ${poem.by.name}`);
	const label = $derived(
		poem.name
			? `${poem.name}. ${poem.text.replaceAll('\n', '. ')}`
			: poem.text.replaceAll('\n', '. ')
	);

	const repoOf = (uri: string) => /^at:\/\/([^/]+)\//.exec(uri)?.[1] ?? '';
	const dateOf = (day: string) =>
		new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		});

	/** Where its words came from, in a line: the day's post (with a link to it), or whose posts. */
	const from = $derived.by(() => {
		const first = poem.sources[0];
		if (poem.day && first) {
			return {
				text: `Words from the post for ${dateOf(poem.day)}`,
				href: client.link(bskyLink(first))
			};
		}
		const repos = [...new Set(poem.sources.map(repoOf).filter(Boolean))];
		if (!repos.length) return null;
		if (repos.length === 1) {
			const whose = repos[0] === poem.by.id ? 'their own' : `${nameOf(repos[0])}’s`;
			return { text: `Words from ${whose} posts`, href: null };
		}
		return { text: `Words from ${repos.length} people’s posts`, href: null };
	});

	/* ── Sharing it ── */

	const copying = $derived(toAnisota.state[poem.id]);
	let drawing = $state(false);
	let drawFailed = $state(false);

	async function toBluesky() {
		if (drawing) return;
		drawing = true;
		drawFailed = false;
		try {
			sharePoem(poem, (await poemPicture(poem, lookOf(frame ?? null))) ?? undefined);
		} catch (e) {
			console.warn('Poem picture', e);
			drawFailed = true;
			sharePoem(poem, undefined);
		} finally {
			drawing = false;
		}
	}

	/* ── Taking it down ── */

	let confirming = $state(false);
	/** Asking before the first copy on Anisota, since the wall is the group's and the copy is public. */
	let offering = $state(false);
</script>

<article
	class={['card poem', { big }]}
	id={poemAnchor(poem.id)}
	data-target={target || undefined}
	aria-label={poem.name || `Poem by ${poem.by.name}`}
>
	<PoemFrame tiles={poem.tiles} board={poem.board} {label} bind:frame />

	<div class="about">
		{#if poem.name}<h3 class="display name">{poem.name}</h3>{/if}
		<div class="by">
			<Disc author={poem.by} size={24} peek /><Byline by={poem.by} at={poem.at} />
			<ModMenu
				class="by-more"
				collection={COLLECTIONS.poem}
				id={poem.id}
				by={poem.by}
				what="this poem"
				link={poemHref(poem.id)}
			/>
		</div>
		{#if from}
			<p class="small muted from">
				{#if from.href}
					<a href={from.href} rel="noopener noreferrer" target="_blank">{from.text}</a>
				{:else}
					{from.text}
				{/if}
			</p>
		{/if}
	</div>

	<Reactions on="poem" id={poem.id} {what} add={false} />

	{#if store.me && !store.sending(poem.id)}
		<div class="acts">
			<ReactButton on="poem" id={poem.id} {what} label />
			{#if !big}
				<a class="act" href={poemHref(poem.id)}>Open<span class="sr-only"> {what}</span></a>
			{/if}
		</div>
	{/if}

	{#if mine}
		<div class="yours small">
			{#if poem.anisota}
				<a
					class="act"
					href={anisotaLink(poem.by.id, rkeyOf(poem.id))}
					rel="noopener"
					target="_blank"
				>
					On Anisota
				</a>
			{:else if copying === 'copying'}
				<span class="act" aria-live="polite">Putting it on Anisota…</span>
			{:else if copying === 'failed'}
				<button class="act" type="button" onclick={() => void toAnisota.copy(poem)}>
					Try Anisota again
				</button>
			{:else if offering}
				<span class="confirm">
					Put it on Anisota? The copy goes in your own account, where anyone can read it, not only
					the group.
					<button
						class="act"
						type="button"
						onclick={() => {
							offering = false;
							void toAnisota.copy(poem);
						}}
					>
						Put it on Anisota
					</button>
					<button class="act" type="button" onclick={() => (offering = false)}>Not now</button>
				</span>
			{:else}
				<button class="act" type="button" onclick={() => (offering = true)}>
					Put it on Anisota too…
				</button>
			{/if}

			{#if poem.bluesky}
				<a class="act" href={client.link(bskyLink(poem.bluesky))} rel="noopener" target="_blank">
					On Bluesky
				</a>
			{:else}
				<button class="act" type="button" disabled={drawing} onclick={toBluesky}>
					{drawing ? 'Drawing it…' : 'Post to Bluesky'}
				</button>
			{/if}

			{#if confirming}
				<span class="confirm">
					Take it down? It goes from the wall for everyone.
					{#if poem.anisota && poem.bluesky}
						Its copy on Anisota and its Bluesky post stay up until you delete them there.
					{:else if poem.anisota}
						Its copy on Anisota stays up until you delete it there.
					{:else if poem.bluesky}
						Its Bluesky post stays up until you delete it there.
					{/if}
					<button class="act danger" type="button" onclick={() => store.removePoem(poem.id)}>
						Take it down
					</button>
					<button class="act" type="button" onclick={() => (confirming = false)}>Keep it</button>
				</span>
			{:else}
				<button class="act" type="button" onclick={() => (confirming = true)}>Take it down…</button>
			{/if}
		</div>
		{#if account.anisota === 'no' && !poem.anisota && copying !== 'copying'}
			<p class="small muted note">
				Putting it on Anisota asks your account for one more permission first: to write Anisota’s
				poem record. You go to your server to allow it and come straight back.
			</p>
		{/if}
		{#if drawFailed}
			<p class="small muted note">The picture couldn’t be drawn, so the post starts without it.</p>
		{/if}
	{/if}
</article>

<style>
	.poem {
		display: grid;
		gap: 10px;
		align-content: start;
		padding: 12px;
	}

	.poem[data-target] {
		animation: lit 2.4s var(--ease-soft);
	}

	@keyframes lit {
		from {
			box-shadow: 0 0 0 3px color-mix(in srgb, var(--room) 55%, transparent);
		}
	}

	.about {
		display: grid;
		gap: 6px;
	}

	.name {
		font-size: 1.15rem;
		line-height: 1.2;
	}

	.big .name {
		font-size: 1.6rem;
	}

	.by {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.by :global(.by-more) {
		margin-left: auto;
	}

	.from a {
		color: inherit;
		text-underline-offset: 2px;
	}

	.acts,
	.yours {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		align-items: center;
	}

	.yours {
		padding-top: 8px;
		border-top: 1px solid var(--border-subtle);
	}

	.act {
		padding: 2px 0;
		font: inherit;
		font-size: 0.9rem;
		color: var(--text-secondary);
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
		text-underline-offset: 3px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	span.act {
		text-decoration: none;
		cursor: default;
	}

	.act:hover:not(:disabled) {
		color: var(--text-primary);
	}

	.act:disabled {
		cursor: progress;
	}

	.act.danger {
		color: var(--danger);
	}

	.confirm {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: center;
		color: var(--text-secondary);
	}

	.note {
		max-width: 52ch;
	}
</style>
