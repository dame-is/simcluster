<script lang="ts">
	import { SITE_NAME } from '#lib/site.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from './Avatar.svelte';
	import { barsLaidOut } from './bars.ts';
	import { cardNumber, communityColor, shortDate } from './load.ts';
	import type { Directory, Member } from './members.ts';
	import Tier from './Tier.svelte';

	/**
	 * A member's card in small, as a badge to wear: a slot punched for a
	 * lanyard, the site's mark, their picture, their label and the day they
	 * joined, and their name and handle. It is handed over when someone
	 * joins the group (src/lib/ui/Welcome.svelte).
	 *
	 * The number, the label and the colour along the top are the ones on
	 * their card in the Directory (IdCard.svelte), which is the full card.
	 * Someone the saved list does not hold has neither a number nor a label,
	 * and their badge is edged in ink. The bars along the foot are worked out
	 * from their DID (bars.ts).
	 *
	 * A `fresh` badge is being handed over now: a light passes across it,
	 * once. When is for whoever shows it to say, as --sheen-at. It also
	 * catches the light where it is told the light is: --glare is how
	 * strongly, --glare-x and --glare-y where.
	 */
	let {
		did,
		name,
		handle,
		pronouns,
		avatar,
		pending = false,
		directory,
		member,
		joined,
		size = 'full',
		foot = true,
		fresh = false
	}: {
		did: string;
		name: string;
		handle?: string | null;
		pronouns?: string;
		avatar?: string;
		/** Whether their profile is still being read. */
		pending?: boolean;
		directory?: Directory;
		/** Their entry in the saved list: null when they are not on it, undefined until it has been read. */
		member: Member | null | undefined;
		/** The day they joined, as YYYY-MM-DD. Left off the badge when it is not known. */
		joined?: string | null;
		/** `small` is for a window with little room. */
		size?: 'full' | 'small';
		/** The strip along its foot, with the bars and their DID. Left off where there is very little room. */
		foot?: boolean;
		fresh?: boolean;
	} = $props();

	const top = $derived(member && directory ? directory.communities.indexOf(member.community) : -1);
	const code = $derived(barsLaidOut(did));
</script>

<article
	class="badge"
	data-size={size}
	style:--c={member && directory ? communityColor(directory, member.community) : undefined}
	aria-label="{name}’s badge"
>
	<i class="punch" aria-hidden="true"></i>

	<header class="band">
		<span class="issuer">
			{#if member === undefined}
				<i class="bone" data-shape="disc" style:--bone-s="24px" aria-hidden="true"></i>
			{:else}
				<Logo lit={top < 0 ? undefined : top} />
			{/if}
			<span class="display">{SITE_NAME}</span>
		</span>
		{#if member}
			<p class="number mono">
				<span class="k" aria-hidden="true">No.</span>
				<span class="sr-only">Number</span>
				{cardNumber(member.number)}
			</p>
		{:else if member === undefined}
			<p class="number mono" aria-hidden="true"><i class="bone" style:--bone-w="3.2em"></i></p>
		{/if}
	</header>

	<div class="face">
		<div class="photo">
			<Avatar
				{did}
				{name}
				src={avatar}
				size={size === 'small' ? 76 : 96}
				small={false}
				shape="photo"
				{pending}
			/>
		</div>

		{#if member !== null || joined}
			<dl class="fields">
				{#if member !== null}
					<div>
						<dt>Label</dt>
						<dd>
							{#if member && directory}
								<Tier {directory} {member} />
							{:else}
								<i class="bone" style:--bone-w="5.5em" aria-hidden="true"></i>
							{/if}
						</dd>
					</div>
				{/if}
				{#if joined}
					<div>
						<dt>Joined</dt>
						<dd class="mono">{shortDate(joined)}</dd>
					</div>
				{/if}
			</dl>
		{/if}

		<div class="who">
			{#if pending}
				<p class="name display">
					<span class="sr-only">{handle ?? name}</span>
					<i class="bone" style:--bone-w="6em" aria-hidden="true"></i>
				</p>
			{:else}
				<p class="name display">{name}</p>
			{/if}
			{#if handle}
				<p class="handle mono">
					<span>@{handle}</span>
					{#if pronouns}<span class="pronouns">{pronouns}</span>{/if}
				</p>
			{/if}
		</div>
	</div>

	{#if foot}
		<footer class="strip">
			<svg class="bars" viewBox="0 0 {code.width} 1" preserveAspectRatio="none" aria-hidden="true">
				{#each code.bars as bar (bar.x)}
					<rect x={bar.x} width={bar.w} height="1" />
				{/each}
			</svg>
			<p class="did mono">{did}</p>
		</footer>
	{/if}

	{#if fresh}<i class="sheen" aria-hidden="true"></i>{/if}
	<i class="glare" aria-hidden="true"></i>
</article>

<style>
	.badge {
		/* Someone the saved list does not hold has no community's colour: their badge is edged in ink. */
		--c: var(--text-primary);
		--pad: 16px;
		position: relative;
		display: grid;
		width: 280px;
		max-width: 100%;
		overflow: hidden;
		text-align: left;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-top: 5px solid var(--c);
		border-radius: var(--radius-card);
	}

	.badge[data-size='small'] {
		--pad: 12px;
		width: 232px;
	}

	/* Where a lanyard clips on: a slot punched through the card, so the paper behind shows. */
	.punch {
		justify-self: center;
		width: 46px;
		height: 10px;
		margin: 9px 0 1px;
		background: var(--bg-primary);
		border: var(--edge) solid var(--border-medium);
		border-radius: 5px;
		box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.14);
	}

	.band {
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		padding: 6px var(--pad) 10px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.issuer {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: 0.98rem;
		--logo-size: 24px;
	}

	.number {
		display: flex;
		gap: 6px;
		align-items: baseline;
		font-size: calc(1.3rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1;
	}

	.k {
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* The picture, with what the list and the group say beside it, and who it is under both. */
	.face {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-areas:
			'photo fields'
			'who who';
		gap: 14px 16px;
		padding: var(--pad);
	}

	.photo {
		display: grid;
		grid-area: photo;
	}

	.who {
		grid-area: who;
	}

	.name {
		font-size: 1.3rem;
		line-height: 1.12;
		overflow-wrap: anywhere;
	}

	/* A long handle breaks where it must. The pronouns go to a line of their own before they are broken. */
	.handle {
		display: flex;
		flex-wrap: wrap;
		column-gap: 9px;
		margin-top: 5px;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.handle > span {
		min-width: 0;
	}

	.pronouns {
		color: var(--text-tertiary);
	}

	/*
	 * One under the other, and together as tall as the picture: the first
	 * level with its top, the last with its foot. Someone the saved list does
	 * not hold has only the day they joined, level with the top.
	 */
	.fields {
		display: grid;
		grid-area: fields;
		gap: 6px;
		align-content: space-between;
	}

	/* What a field is called: small capitals in the mono, as on the full card. */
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
		margin-top: 1px;
		font-size: 0.94rem;
		font-weight: 600;
		line-height: 1.4rem;
	}

	dd.mono {
		font-size: calc(0.94rem * var(--mono-scale));
	}

	.strip {
		display: grid;
		gap: 6px;
		padding: 10px var(--pad) 9px;
		background: var(--bg-secondary);
		border-top: var(--edge) solid var(--border-subtle);
	}

	.bars {
		display: block;
		width: 100%;
		height: 20px;
		fill: var(--text-primary);
		shape-rendering: crispEdges;
	}

	.did {
		font-size: calc(0.68rem * var(--mono-scale));
		line-height: 1.3;
		color: var(--text-tertiary);
		letter-spacing: 0.03em;
		overflow-wrap: anywhere;
	}

	.badge[data-size='small'] .issuer {
		font-size: 0.9rem;
		--logo-size: 20px;
	}

	.badge[data-size='small'] .number {
		font-size: calc(1.1rem * var(--mono-scale));
	}

	.badge[data-size='small'] .face {
		gap: 10px 12px;
	}

	.badge[data-size='small'] dd {
		line-height: 1.25rem;
	}

	.badge[data-size='small'] .name {
		font-size: 1.12rem;
	}

	.badge[data-size='small'] .strip {
		padding-block: 8px 7px;
	}

	.badge[data-size='small'] .bars {
		height: 15px;
	}

	/* ─── Being handed over ─── */

	/* A light that crosses the card once, in the colour of its edge. */
	.sheen {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: linear-gradient(
			105deg,
			transparent 36%,
			color-mix(in srgb, var(--c) 20%, transparent) 50%,
			transparent 64%
		);
		translate: 110% 0;
		animation: badge-sheen 780ms var(--ease-move) var(--sheen-at, 0ms) backwards;
	}

	@keyframes badge-sheen {
		from {
			translate: -110% 0;
		}
	}

	/* And the light it catches when it is turned towards a pointer. */
	.glare {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: radial-gradient(
			circle at var(--glare-x, 50%) var(--glare-y, 0%),
			color-mix(in srgb, var(--c) 16%, transparent),
			transparent 62%
		);
		opacity: var(--glare, 0);
		transition: opacity var(--motion-panel) var(--ease-soft);
	}

	@media (prefers-reduced-motion: reduce) {
		.sheen {
			animation: none;
		}
	}

	/* Where the system picks the colours a tint would not show, so there are no lights. */
	@media (forced-colors: active) {
		.sheen,
		.glare {
			display: none;
		}
	}
</style>
