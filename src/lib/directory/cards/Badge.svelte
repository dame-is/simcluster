<script lang="ts">
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from '../Avatar.svelte';
	import GroupPath from '../GroupPath.svelte';
	import { cardNumber, communityColor } from '../load.ts';
	import Tier from '../Tier.svelte';
	import { mutualWord, type CardProps } from './types.ts';

	/**
	 * The small card stood on end, as a badge: its community's ink along the
	 * top, the mark lit where its community is and its number, its picture
	 * over its name and handle, the communities it sits in as the map's own
	 * badges, and its label and mutuals along the foot. The card on an
	 * account's page, in small.
	 */
	let { directory, member, name, avatar, href }: CardProps = $props();

	const top = $derived(directory.communities.indexOf(member.community));
</script>

<a class="member" {href} style:--c={communityColor(directory, member.community)}>
	<span class="head mono">
		<Logo lit={top < 0 ? undefined : top} />
		<span class="no">
			<span class="k" aria-hidden="true">No.</span>
			<span class="sr-only">Number</span>
			{cardNumber(member.number)}
		</span>
	</span>
	<span class="who">
		<Avatar did={member.did} {name} src={avatar} size={72} shape="photo" />
		<strong>{name}</strong>
		<span class="handle mono">@{member.handle}</span>
	</span>
	{#if member.path.length}
		<span class="place"><GroupPath {directory} path={member.path} /></span>
	{/if}
	<span class="foot mono">
		<Tier {directory} {member} />
		<span>{member.mutuals} {mutualWord(member.mutuals)}</span>
	</span>
</a>

<style>
	.member {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto auto;
		height: 100%;
		overflow: hidden;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-top: 4px solid var(--c);
		border-radius: var(--radius-card);
	}

	.member:hover {
		border-right-color: var(--room);
		border-bottom-color: var(--room);
		border-left-color: var(--room);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 10px 0;
		font-size: calc(0.8rem * var(--mono-scale));
		--logo-size: 24px;
	}

	.no {
		font-weight: 700;
	}

	.k {
		font-weight: 500;
		color: var(--text-tertiary);
	}

	.who {
		display: grid;
		align-content: center;
		justify-items: center;
		min-width: 0;
		padding: 0 12px;
		line-height: 1.25;
		text-align: center;
	}

	strong,
	.handle {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	strong {
		margin-top: 10px;
		font-size: 1rem;
		font-weight: 650;
	}

	.handle {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.place {
		display: flex;
		justify-content: center;
		padding: 0 8px 10px;
		line-height: 1;
	}

	.foot {
		display: flex;
		gap: 8px;
		align-items: center;
		justify-content: space-between;
		height: 28px;
		padding: 0 10px;
		font-size: calc(0.74rem * var(--mono-scale));
		color: var(--text-tertiary);
		white-space: nowrap;
		background: var(--bg-secondary);
		border-top: var(--edge) solid var(--border-subtle);
	}
</style>
