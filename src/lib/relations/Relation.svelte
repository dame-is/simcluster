<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import BlockButton from './BlockButton.svelte';
	import FollowButton from './FollowButton.svelte';
	import RelationLine from './RelationLine.svelte';

	/**
	 * Everything about the signed-in person and one account in one block: how
	 * they stand, who they know in common, and the buttons to follow and to
	 * block. For a side panel (the Map's). A page with room of its own puts
	 * the parts where they fit (src/lib/directory/MemberPage.svelte).
	 */
	let {
		did,
		handle,
		hrefFor
	}: { did: string; handle: string; hrefFor?: (did: string) => string | undefined } = $props();
</script>

{#if account.status === 'in'}
	<div class="relation">
		<RelationLine {did} {hrefFor} />
		{#if account.did !== did}
			<div class="row">
				<FollowButton {did} {handle} />
				<!-- Made anew for each account: a side panel may keep this block while another is picked, and a
				     block half asked for is only for the one it was asked about. -->
				{#key did}<BlockButton {did} {handle} />{/key}
			</div>
		{/if}
	</div>
{/if}

<style>
	.relation {
		display: grid;
		gap: 10px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
</style>
