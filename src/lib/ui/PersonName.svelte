<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';

	/**
	 * Someone's name in a list of who is around, and under it their status
	 * when they have one (src/lib/data/status.ts): its emoji, then its words.
	 * Each keeps to one line and is cut short where there is not room; the
	 * whole status is in the line's title. Their disc beside it leaves its
	 * badge off (Disc's `badge`), since the emoji is here.
	 */
	let { person, class: extra = '' }: { person: Person; class?: string } = $props();

	const status = $derived(person.status);
</script>

<span class={['named', extra]}>
	<span class="name">{nameOf(person)}</span>
	{#if status}
		<span class="status" title={status.text ? `${status.emoji} ${status.text}` : undefined}>
			<span class="emoji">{status.emoji}</span>
			{#if status.text}<span class="words">{status.text}</span>{/if}
		</span>
	{/if}
</span>

<style>
	.named {
		display: grid;
		min-width: 0;
	}

	.name {
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.status {
		display: flex;
		gap: 5px;
		align-items: baseline;
		min-width: 0;
		font-size: 0.82rem;
		font-weight: 400;
		line-height: 1.3;
		color: var(--text-secondary);
	}

	.emoji {
		flex: none;
	}

	.words {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
