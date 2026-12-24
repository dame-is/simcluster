<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from '#lib/ui/motion.ts';
	import CrownCount from '#lib/landmarks/CrownCount.svelte';
	import { crownsOf, reigns } from '#lib/landmarks/crowns.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from './Avatar.svelte';
	import GroupPath from './GroupPath.svelte';
	import { cardNumber, communityColor, shortDate } from './load.ts';
	import Locator from './Locator.svelte';
	import type { Directory, Member } from './members.ts';
	import type { Profile } from './profiles.svelte.ts';
	import Tier from './Tier.svelte';

	/**
	 * An account as a card to carry: its picture, name and handle, its
	 * number, its label, and where it sits on the map, in words and drawn.
	 * Everything but the picture, the name and the pronouns is from the graph
	 * file; those three are Bluesky's, when it gives them. Anyone who has
	 * been Top Chicken has their crowns on it too, read from Top Chicken's
	 * own posts.
	 *
	 * While Bluesky's part is still being read (`pending`), the picture and
	 * the name are bones, and they fade in where the bones stood.
	 */
	let {
		directory,
		member,
		profile,
		name,
		pending = false
	}: {
		directory: Directory;
		member: Member;
		profile?: Profile;
		name: string;
		pending?: boolean;
	} = $props();

	const top = $derived(directory.communities.indexOf(member.community));
	const chicken = $derived(crownsOf(member.did));
	const reigning = $derived(reigns(member.did));
</script>

<!-- What stands in for a card when not even the list has been read. -->
{#snippet bones()}
	<div class="id">
		<div class="band">
			<span class="issuer">
				<i class="bone" data-shape="disc" style:--bone-s="30px"></i>
				<i class="bone" style:--bone-w="6em"></i>
			</span>
			<p class="number mono"><i class="bone" style:--bone-w="3.2em"></i></p>
		</div>
		<div class="face">
			<div class="who">
				<i class="bone photo" data-shape="block"></i>
				<div class="name">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2 class="display"><i class="bone" style:--bone-w="7em"></i></h2>
					<p class="handle mono"><i class="bone" style:--bone-w="11em"></i></p>
				</div>
			</div>
			<dl class="fields">
				{#each [[3, 6], [6.5, 4.5]] as [k, v], i (i)}
					<div>
						<dt><i class="bone" style:--bone-w="{k}em"></i></dt>
						<dd><i class="bone" style:--bone-w="{v}em"></i></dd>
					</div>
				{/each}
			</dl>
			<div class="place">
				<i class="bone caption" style:--bone-w="6em"></i>
				<i class="bone map" data-shape="block" style:--bone-h="min(42vw, 220px)"></i>
				<i class="bone path" style:--bone-w="9em"></i>
			</div>
		</div>
		<div class="strip mono">
			<i class="bone" style:--bone-w="min(100%, 20em)"></i>
			<i class="bone" style:--bone-w="9em"></i>
		</div>
	</div>
{/snippet}

<article class="id" style:--c={communityColor(directory, member.community)}>
	<header class="band">
		<span class="issuer">
			<Logo lit={top < 0 ? undefined : top} />
			<span class="display">{SITE_NAME}</span>
		</span>
		<p class="number mono">
			<span class="k" aria-hidden="true">No.</span>
			<span class="sr-only">Number</span>
			{cardNumber(member.number)}
		</p>
	</header>

	<div class="face">
		<div class="who">
			<Avatar
				did={member.did}
				{name}
				src={profile?.avatar}
				size={112}
				small={false}
				shape="photo"
				{pending}
			/>
			<div class="name">
				{#if pending}
					<h2 class="display">
						<span class="sr-only">{member.handle}</span>
						<i class="bone" style:--bone-w="7em" aria-hidden="true"></i>
					</h2>
				{:else}
					<h2 class="display" in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>
						{name}
					</h2>
				{/if}
				<p class="handle mono">
					@{profile?.handle ?? member.handle}{#if profile?.pronouns}<span class="pronouns">
							{profile.pronouns}
						</span>{/if}
				</p>
			</div>
		</div>

		<dl class="fields">
			<div>
				<dt>Label</dt>
				<dd>
					<Tier {directory} {member} />
				</dd>
			</div>
			<div>
				<dt>Mutuals here</dt>
				<dd class="mono">{member.mutuals} of {directory.members.length - 1}</dd>
			</div>
			{#if chicken}
				<div>
					<dt>Top Chicken</dt>
					<dd>
						<CrownCount count={chicken.crowns.length} size={14} />{#if reigning}, reigning{/if}
					</dd>
				</div>
			{/if}
			{#if member.hosting}
				<div class="wide">
					<dt>Hosted on</dt>
					<dd>{member.hosting}</dd>
				</div>
			{/if}
		</dl>

		{#if member.path.length}
			<figure class="place">
				<figcaption>Community</figcaption>
				<Locator {directory} {member} />
				<p class="path"><GroupPath {directory} path={member.path} /></p>
			</figure>
		{/if}
	</div>

	<footer class="strip mono">
		<span class="did">{member.did}</span>
		<span>As labelled {shortDate(directory.gathered)}</span>
	</footer>
</article>

<style>
	.id {
		display: grid;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-top: 5px solid var(--c);
		border-radius: var(--radius-card);
	}

	.band {
		display: flex;
		gap: 16px;
		align-items: center;
		justify-content: space-between;
		padding: 12px 20px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.issuer {
		display: flex;
		gap: 9px;
		align-items: center;
		font-size: 1.05rem;
		--logo-size: 30px;
	}

	.number {
		display: flex;
		gap: 7px;
		align-items: baseline;
		font-size: calc(1.5rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1;
	}

	.k {
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* The face: who it is and what the list says on the left, where it sits on the right. */
	.face {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 8fr);
		grid-template-areas:
			'who place'
			'fields place';
		grid-template-rows: auto 1fr;
		gap: 18px 28px;
		padding: 20px;
	}

	.who {
		display: grid;
		grid-area: who;
		gap: 14px;
		justify-items: start;
	}

	/* The picture's bone, the picture's size. */
	.photo {
		--bone-w: 112px;
		--bone-h: 112px;
	}

	h2 {
		font-size: clamp(1.35rem, 3.2vw, 1.75rem);
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	.handle {
		margin-top: 6px;
		font-size: calc(0.92rem * var(--mono-scale));
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.pronouns {
		margin-left: 10px;
		color: var(--text-tertiary);
	}

	.fields {
		display: grid;
		grid-area: fields;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px 20px;
	}

	.wide {
		grid-column: 1 / -1;
	}

	/* What a field is called: small capitals in the mono, as on a card. */
	dt,
	figcaption {
		font-family: var(--font-mono);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.07em;
	}

	/* One height of line for every value, whichever face it is set in, so two side by side sit level. */
	dd {
		margin-top: 3px;
		font-size: 0.98rem;
		font-weight: 600;
		line-height: 1.5rem;
		overflow-wrap: anywhere;
	}

	dd.mono {
		font-size: calc(0.98rem * var(--mono-scale));
	}

	.place {
		display: grid;
		grid-area: place;
		gap: 10px;
		align-content: start;
		padding-left: 28px;
		border-left: var(--edge) solid var(--border-subtle);
	}

	.path {
		line-height: 1;
	}

	.strip {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		justify-content: space-between;
		padding: 9px 20px;
		font-size: calc(0.74rem * var(--mono-scale));
		color: var(--text-tertiary);
		letter-spacing: 0.03em;
		background: var(--bg-secondary);
		border-top: var(--edge) solid var(--border-subtle);
	}

	.did {
		overflow-wrap: anywhere;
	}

	/*
	 * On a narrow card everything stacks, and it is kept short enough that the
	 * map is on the first screen of a phone: a smaller picture beside the name,
	 * the fields two by two, and a little less air between them all.
	 */
	@media (max-width: 640px) {
		.face {
			grid-template-columns: minmax(0, 1fr);
			grid-template-areas:
				'who'
				'fields'
				'place';
			grid-template-rows: auto;
			gap: 12px;
			padding: 14px 16px;
		}

		.who {
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
		}

		.who > :global(.avatar),
		.photo {
			--bone-w: 64px;
			--bone-h: 64px;
			width: 64px;
			height: 64px;
			font-size: 19px;
		}

		.fields {
			gap: 10px 16px;
		}

		/* The host is a short phrase, so here it takes a column like the rest and the fields stay two by two. */
		.wide {
			grid-column: auto;
		}

		dd {
			margin-top: 2px;
			line-height: 1.4rem;
		}

		/* The map under a rule, and its key beside its caption, read like the fields above it. */
		.place {
			grid-template-columns: auto minmax(0, 1fr);
			grid-template-areas:
				'caption path'
				'map map';
			gap: 8px 16px;
			align-items: center;
			padding-top: 12px;
			padding-left: 0;
			border-top: var(--edge) solid var(--border-subtle);
			border-left: 0;
		}

		figcaption,
		.caption {
			grid-area: caption;
		}

		.place > :global(.locator),
		.map {
			grid-area: map;
		}

		.path {
			grid-area: path;
			justify-self: end;
			text-align: right;
		}

		.band {
			padding: 9px 16px;
			--logo-size: 26px;
		}

		.strip {
			padding-right: 16px;
			padding-left: 16px;
		}
	}
</style>
