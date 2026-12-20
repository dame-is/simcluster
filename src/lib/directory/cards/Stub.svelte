<script lang="ts">
	import Avatar from '../Avatar.svelte';
	import { cardNumber, communityColor, communityOn } from '../load.ts';
	import Tier from '../Tier.svelte';
	import { mutualWord, type CardProps } from './types.ts';

	/**
	 * The small card as a ticket: a stub in its community's ink that says
	 * where the account sits, the coarser communities small over the finest
	 * one large, then its picture, name and number, its handle, its label and
	 * its mutuals. As short as a row, so the list stays dense.
	 */
	let { directory, member, name, avatar, href }: CardProps = $props();

	const finest = $derived(member.path.at(-1) ?? '');
	const above = $derived(member.path.slice(0, -1));
</script>

<a
	class="member"
	{href}
	style:--c={communityColor(directory, member.community)}
	style:--on={communityOn(directory, member.community)}
>
	<span class="stub mono">
		<span class="sr-only">Community {member.path.join(', then ')}</span>
		{#if above.length}<span class="above" aria-hidden="true">{above.join(' › ')}</span>{/if}
		<span class="finest" aria-hidden="true">{finest}</span>
	</span>
	<Avatar did={member.did} {name} src={avatar} size={44} shape="photo" />
	<span class="who">
		<span class="first">
			<strong>{name}</strong>
			<span class="no mono">
				<span class="k" aria-hidden="true">No.</span>
				<span class="sr-only">Number</span>
				{cardNumber(member.number)}
			</span>
		</span>
		<span class="handle mono">@{member.handle}</span>
		<span class="where mono">
			<Tier {directory} {member} />
			<span class="dot" aria-hidden="true">·</span>
			{member.mutuals}
			{mutualWord(member.mutuals)}
		</span>
	</span>
</a>

<style>
	.member {
		display: grid;
		grid-template-columns: calc(var(--cell) * 1.5) auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		height: 100%;
		padding-right: 12px;
		overflow: hidden;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.member:hover {
		border-color: var(--room);
	}

	/* Where it sits, on its community's ink: the way down in small, the finest community large. */
	.stub {
		display: grid;
		gap: 4px;
		align-content: center;
		justify-items: center;
		align-self: stretch;
		font-size: 1rem;
		line-height: 1;
		color: var(--on);
		background: var(--c);
	}

	.above {
		font-size: calc(0.7rem * var(--mono-scale));
		font-weight: 600;
	}

	.finest {
		font-size: calc(1.12rem * var(--mono-scale));
		font-weight: 800;
	}

	.who {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		line-height: 1.25;
	}

	.first {
		display: flex;
		gap: 8px;
		align-items: baseline;
		justify-content: space-between;
	}

	strong,
	.handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* The name gives way to the number beside it, which is never cut. */
	strong {
		min-width: 0;
		font-size: 0.98rem;
		font-weight: 650;
	}

	.no {
		flex: none;
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-secondary);
	}

	.k {
		font-weight: 500;
		color: var(--text-tertiary);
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
		white-space: nowrap;
	}

	.dot {
		color: var(--text-faint);
	}
</style>
