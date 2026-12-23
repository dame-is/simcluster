<script lang="ts">
	import type { MessageStanding } from './dm.ts';
	import Sender from './Sender.svelte';

	/**
	 * What stops someone's Bluesky messages reaching them, in a sentence, for
	 * Settings (./MessageSettings.svelte) and the card that first offers them
	 * (src/lib/push/Offer.svelte).
	 */
	let { standing, from }: { standing: MessageStanding | undefined; from: string } = $props();
</script>

<Sender {from} />
{#if standing === 'follow'}
	can’t message you until you follow it.
{:else if standing === 'off'}
	can’t message you: messages are off in your Bluesky settings.
{:else if standing === 'blocked'}
	can’t message you: there’s a block between you.
{:else}
	hasn’t been able to message you yet.
{/if}
