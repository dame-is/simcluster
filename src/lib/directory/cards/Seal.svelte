<script lang="ts">
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from '../Avatar.svelte';
	import { cardNumber, communityColor } from '../load.ts';
	import Tier from '../Tier.svelte';
	import { mutualWord, type CardProps } from './types.ts';

	/**
	 * The small card as a plain row with a seal: picture, name and handle,
	 * its label, the finest community it sits in and its mutuals, and on the
	 * right the mark, lit where its community is, over its number. The
	 * quietest of the drawings, and the nearest to a row in a list.
	 */
	let { directory, member, name, avatar, href }: CardProps = $props();

	const top = $derived(directory.communities.indexOf(member.community));
	const finest = $derived(member.path.at(-1) ?? '');
</script>

<a class="member" {href} style:--c={communityColor(directory, member.community)}>
	<Avatar did={member.did} {name} src={avatar} size={44} />
	<span class="who">
		<strong>{name}</strong>
		<span class="handle mono">@{member.handle}</span>
		<span class="where mono">
			<Tier {directory} {member} />
			{#if finest}
				<span class="dot" aria-hidden="true">·</span>
				<span class="community">
					<span class="sr-only">community</span>
					{finest}
				</span>
			{/if}
			<span class="dot" aria-hidden="true">·</span>
			{member.mutuals}
			{mutualWord(member.mutuals)}
		</span>
	</span>
	<span class="seal">
		<Logo lit={top < 0 ? undefined : top} />
		<span class="no mono">
			<span class="k" aria-hidden="true">No.</span>
			<span class="sr-only">Number</span>
			{cardNumber(member.number)}
		</span>
	</span>
</a>

<style>
	.member {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 12px;
		align-items: center;
		height: 100%;
		padding: 0 10px 0 12px;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.member:hover {
		border-color: var(--room);
	}

	.who {
		display: grid;
		min-width: 0;
		line-height: 1.25;
	}

	.who > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	strong {
		font-size: 0.98rem;
		font-weight: 650;
	}

	.handle {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.where {
		display: flex;
		gap: 5px;
		align-items: baseline;
		margin-top: 4px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	/* In its community's ink, deepened until small type reads in it. */
	.community {
		font-weight: 700;
		color: color-mix(in srgb, var(--c) var(--name-mix), var(--text-primary));
	}

	.dot {
		color: var(--text-faint);
	}

	.seal {
		display: grid;
		gap: 5px;
		justify-items: center;
		--logo-size: 32px;
	}

	.no {
		font-size: calc(0.7rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.k {
		font-weight: 500;
		color: var(--text-tertiary);
	}
</style>
