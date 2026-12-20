<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { faceFor } from '#lib/atproto/faces.svelte.ts';
	import { handleOf } from '#lib/atproto/names.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import { roomById, type Room } from '#lib/rooms.ts';

	/**
	 * Someone on the floor as an ID card, the way they come up when their disc
	 * is pressed: their picture, their name and handle, and where they are
	 * now. It comes up out of the foot of the panel, as a card drawn from a
	 * pocket (no movement where less is asked for).
	 *
	 * From it, their full profile: their page in the Directory, when they are
	 * in the list it reads, or otherwise their profile in the app this
	 * visitor reads Bluesky with. Whether they are in the list is found out
	 * the first time a card opens: the list is read then, once a visit.
	 */
	let { person, onroom, close }: { person: Person; onroom: (room: Room) => void; close: Snippet } =
		$props();

	const face = $derived(faceFor(person.did));
	const handle = $derived(profiles.get(person.did)?.handle ?? handleOf(person.did));
	const where = $derived(roomById(person.place) ?? null);
	const their = $derived(person.you ? 'your' : 'their');
	const titleId = $props.id();

	/** Their name in the Directory's addresses: null when they are not in it, undefined until that is known. */
	let slug = $state<string | null | undefined>(undefined);
	$effect(() => {
		const did = person.did;
		slug = undefined;
		loadDirectory().then(
			(directory) => {
				if (person.did === did) slug = directory.members.find((m) => m.did === did)?.slug ?? null;
			},
			() => {
				if (person.did === did) slug = null;
			}
		);
	});
</script>

<article class="card" style:--c={where?.color ?? 'var(--border-strong)'} aria-labelledby={titleId}>
	<header class="band">
		<p class="issuer mono">
			<span>simcluster</span>
			<span class="kind">{person.you ? 'You' : 'Member'}</span>
		</p>
		{@render close()}
	</header>

	<div class="face">
		<Avatar
			did={person.did}
			name={person.name}
			src={face?.photo}
			size={84}
			small={false}
			shape="photo"
		/>
		<div class="who">
			<h2 id={titleId} class="display">{nameOf(person)}</h2>
			{#if handle}<p class="handle mono">@{handle}</p>{/if}
		</div>
	</div>

	<dl class="fields">
		<div>
			<dt>Now</dt>
			<dd>
				{#if where}
					<button class="where" type="button" onclick={() => onroom(where)}>
						<i class="swatch" aria-hidden="true"></i>
						In {where.name}
					</button>
				{:else}
					In the halls, between rooms
				{/if}
			</dd>
		</div>
	</dl>

	{#if person.you}
		<p class="note small">
			{#if person.hidden}
				Only you see this. You’ve hidden where you are, so other members don’t see you on the floor.
			{:else}
				Other members see your disc wherever you are.
			{/if}
			<a href={resolve('/settings')}>{person.hidden ? 'Show me again' : 'Hide where I am'}</a>
		</p>
	{/if}

	<div class="actions">
		{#if slug}
			<a class="btn" data-kind="primary" href={resolve('/directory/[account]', { account: slug })}>
				Open {their} full profile
			</a>
		{:else if slug === null}
			<a class="btn" href={client.profile(person.did)} rel="noopener noreferrer">
				Open {their} profile in {client.current.name}
			</a>
		{:else}
			<i class="bone" data-shape="block" style:--bone-w="10em" style:--bone-h="36px"></i>
		{/if}
	</div>
</article>

<style>
	.card {
		display: grid;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-top: 5px solid var(--c);
		border-radius: var(--radius-card);
		transform-origin: 50% 100%;
		animation: draw var(--motion-travel) var(--ease-soft) both;
	}

	/* Drawn up out of a pocket: from a little below, tipped, and a touch small. */
	@keyframes draw {
		from {
			opacity: 0;
			transform: translateY(28px) rotate(-2deg) scale(0.94);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.card {
			animation: none;
		}
	}

	.band {
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		padding: 6px 8px 6px 16px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.issuer {
		display: flex;
		gap: 10px;
		align-items: baseline;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 700;
		letter-spacing: 0.04em;
	}

	.kind {
		font-weight: 500;
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.07em;
	}

	.face {
		display: flex;
		gap: 14px;
		align-items: center;
		padding: 16px 16px 4px;
	}

	.who {
		min-width: 0;
	}

	h2 {
		font-size: 1.3rem;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}

	.handle {
		margin-top: 4px;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.fields {
		padding: 12px 16px 0;
	}

	dt {
		font-family: var(--font-mono);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.72rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.07em;
	}

	dd {
		margin-top: 3px;
		font-weight: 600;
	}

	.where {
		display: inline-flex;
		gap: 8px;
		align-items: center;
		padding: 0;
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
		text-underline-offset: 3px;
	}

	.where:hover {
		text-decoration-color: currentColor;
	}

	.swatch {
		width: 12px;
		height: 12px;
		background: var(--c);
		border-radius: 3px;
	}

	.note {
		padding: 12px 16px 0;
		color: var(--text-secondary);
	}

	.actions {
		display: flex;
		padding: 16px;
	}
</style>
