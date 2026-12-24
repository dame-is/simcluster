<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { loadDirectory, loadGround } from '#lib/directory/load.ts';
	import MemberPage, { bones } from '#lib/directory/MemberPage.svelte';
	import { memberNamed } from '#lib/directory/members.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('directory')!;
	const ready = loadDirectory();
	// The card has a small map on it: a worker works its ground out while the list is read and the card drawn.
	void loadGround();
	const account = $derived(page.params.account ?? '');
</script>

<RoomShell {room} title={account.startsWith('did:') ? 'Directory' : `@${account}`}>
	<Skeleton of={ready} label="Reading the list…" {bones}>
		{#snippet children(directory)}
			{const member = $derived(memberNamed(directory, account))}
			{#if member}
				{#key member.did}
					<MemberPage {directory} {member} />
				{/key}
			{:else}
				<h2 class="display">Nobody here by that name</h2>
				<p class="missing">
					<span class="mono">{account}</span> is not in the list as it was last read. If they
					changed their handle since, they are under the old one in the
					<a href={resolve('/directory')}>directory</a>.
				</p>
			{/if}
		{/snippet}
		{#snippet failed()}
			<p>The list didn't load. Reload the page to try again.</p>
		{/snippet}
	</Skeleton>
</RoomShell>

<style>
	h2 {
		font-size: 1.5rem;
	}

	.missing {
		max-width: 60ch;
		margin-top: var(--u);
		color: var(--text-secondary);
	}
</style>
