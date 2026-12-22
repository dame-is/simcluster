<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';

	/**
	 * Someone's name in a list of who is around, and under it their status when
	 * they have one (src/lib/data/status.ts). Their disc beside it leaves its
	 * badge off (Disc's `badge`), since the emoji is here. Someone who has the
	 * site open but is looking elsewhere, and has no status, has that said
	 * under their name instead; with a status, their faded disc says it.
	 */
	let { person, class: extra = '' }: { person: Person; class?: string } = $props();

	const status = $derived(person.status);
	const away = $derived(!person.you && person.away !== null);
</script>

<span class={['named', extra]}>
	<span class="name">{nameOf(person)}</span>
	{#if status}
		<span class="status" title={status.text ? `${status.emoji} ${status.text}` : undefined}>
			<span class="emoji">{status.emoji}</span>
			{#if status.text}<span class="words">{status.text}</span>{/if}
			{#if away}<span class="sr-only">(looking elsewhere)</span>{/if}
		</span>
	{:else if away}
		<span class="status"><span class="words">looking elsewhere</span></span>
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
