<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { faceFor } from '#lib/atproto/faces.svelte.ts';
	import { handleOf } from '#lib/atproto/names.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { timeAgo, timeAhead } from '#lib/data/text.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { slugOf } from '#lib/directory/load.ts';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import PokeButton from '#lib/poke/PokeButton.svelte';
	import { roomById, type Room } from '#lib/rooms.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import { SITE_NAME } from '#lib/site.ts';

	/**
	 * Someone on the floor as an ID card, which comes up when their disc is
	 * pressed: their picture, their name and handle, where they are, and their
	 * status. It fills the card that rises beside them (or a phone's sheet),
	 * and its band, in the colour of the room they are in, runs to that card's
	 * edges.
	 *
	 * From it, their full profile: their page in the Directory, when they are
	 * in the list it reads, or otherwise their profile in the app this
	 * visitor reads Bluesky with. Whether they are in the list is found out
	 * the first time a card opens: the list is read then, once a visit.
	 *
	 * Someone else's card says when they have the site open but are looking
	 * elsewhere, and has the button that pokes them (src/lib/poke), which is
	 * what gets their attention then.
	 *
	 * Your own card also sets your status, and says who sees where you are,
	 * and changes it.
	 */
	let { person, onroom, close }: { person: Person; onroom: (room: Room) => void; close: Snippet } =
		$props();

	const face = $derived(faceFor(person.did));
	const handle = $derived(profiles.get(person.did)?.handle ?? handleOf(person.did));
	const where = $derived(roomById(person.place) ?? null);
	const status = $derived(person.status);
	const their = $derived(person.you ? 'your' : 'their');
	const titleId = $props.id();

	/** Their name in the Directory's addresses: null when they are not in it, undefined until that is known. */
	let slug = $state<string | null | undefined>(undefined);
	// `person` is a new object whenever anyone's presence changes. Only another DID is someone else.
	const did = $derived(person.did);
	$effect(() => {
		const asked = did;
		slug = undefined;
		void slugOf(asked).then((found) => {
			if (did === asked) slug = found;
		});
	});
</script>

<article class="id" style:--c={where?.color ?? 'var(--border-strong)'} aria-labelledby={titleId}>
	<header class="band">
		<p class="issuer mono">
			<span>{SITE_NAME}</span>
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
				{#if !person.you && person.away !== null}
					<span class="away small muted">
						Looking elsewhere{timeAgo(person.away, clock.now) === 'just now'
							? ''
							: `, since ${timeAgo(person.away, clock.now)}`}
					</span>
				{/if}
			</dd>
		</div>
		{#if status && !person.you}
			<div>
				<dt>Status</dt>
				<dd class="status">
					<span class="emoji" aria-hidden="true">{status.emoji}</span>
					<span>
						<span class="words">{status.text || status.emoji}</span>
						{#if status.until !== null}
							<span class="small muted">until {timeAhead(status.until, clock.now)}</span>
						{/if}
					</span>
				</dd>
			</div>
		{/if}
	</dl>

	{#if person.you}
		<div class="note">
			<PresenceChoice />
			{#if person.hidden}
				<p class="small">Only you see your disc. Other members don’t see you anywhere on Home.</p>
			{/if}
		</div>
	{/if}

	<div class="actions">
		{#if slug}
			<a class="btn" data-kind="primary" href={resolve('/directory/[account]', { account: slug })}>
				Open {their} full profile
			</a>
		{:else if slug === null}
			<a class="btn" href={client.profile(person.did)} rel="noopener noreferrer">
				Open {their} profile {client.inApp}
			</a>
		{:else}
			<i class="bone" data-shape="block" style:--bone-w="10em" style:--bone-h="36px"></i>
		{/if}
		<PokeButton {person} says />
	</div>
</article>

<style>
	/* What holds it has the border and the padding: the band reaches out over that padding to its edges. */
	.id {
		display: grid;
		margin: calc(var(--says-top, 16px) * -1) -16px -16px;
	}

	.band {
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		padding: 6px 8px 6px 16px;
		border-top: 5px solid var(--c);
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
		word-spacing: var(--mono-word);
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

	.fields > div + div {
		margin-top: 10px;
	}

	.status {
		display: flex;
		gap: 8px;
		align-items: flex-start;
	}

	.status .emoji {
		font-size: 1.2rem;
		line-height: 1.2;
	}

	.status > span:last-child {
		display: grid;
		min-width: 0;
	}

	.words {
		overflow-wrap: anywhere;
	}

	.status .small {
		font-weight: 500;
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
		display: grid;
		gap: 10px;
		margin: 14px 16px 0;
		padding-top: 12px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.note > p {
		color: var(--text-secondary);
	}

	.away {
		display: block;
		margin-top: 2px;
		font-weight: 500;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 16px;
	}
</style>
