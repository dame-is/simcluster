<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { loadDirectory } from '#lib/directory/load.ts';
	import MemberPage from '#lib/directory/MemberPage.svelte';
	import { memberNamed } from '#lib/directory/members.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('directory')!;
	const ready = loadDirectory();
	const account = $derived(page.params.account ?? '');
</script>

<RoomShell {room} title={account.startsWith('did:') ? 'Directory' : `@${account}`}>
	<a class="up" href={resolve('/directory')}>Directory</a>
	{#await ready}
		<p class="muted">Reading the list…</p>
	{:then directory}
		{const member = $derived(memberNamed(directory, account))}
		{#if member}
			{#key member.did}
				<MemberPage {directory} {member} />
			{/key}
		{:else}
			<h2 class="display">Nobody here by that name</h2>
			<p class="missing">
				<span class="mono">{account}</span> is not in the list as it was last read. If they changed
				their handle since, they are under the old one in the
				<a href={resolve('/directory')}>directory</a>.
			</p>
		{/if}
	{:catch}
		<p>The list didn't load. Reload the page to try again.</p>
	{/await}
</RoomShell>

<style>
	.up {
		display: inline-block;
		margin-bottom: var(--u);
		font-size: 0.9rem;
		font-weight: 600;
	}

	h2 {
		font-size: 1.5rem;
	}

	.missing {
		max-width: 60ch;
		margin-top: var(--u);
		color: var(--text-secondary);
	}
</style>
