<!--
  The part of a settings page (src/routes/settings) that is for members of
  the group. A member gets the settings themselves. Anyone else gets one
  card that says what members choose here (`about`). While the site is
  still finding out which they are, bones stand where the cards will be, so
  a member is never shown the visitor's card first.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import Setting from './Setting.svelte';

	let { about, children }: { about: string; children: Snippet } = $props();

	const now = $derived(access());
</script>

<Skeleton ready={now.kind !== 'checking'} label={now.kind === 'checking' ? now.text : ''}>
	{#snippet bones()}
		<div class="stack">
			{#each [46, 72] as width (width)}
				<div class="card waiting">
					<i class="bone" style:--bone-w="9em"></i>
					<i class="bone" data-shape="block" style:--bone-w="15em" style:--bone-h="32px"></i>
					<i class="bone" style:--bone-w="{width}%"></i>
				</div>
			{/each}
		</div>
	{/snippet}

	<div class="stack">
		{#if now.kind === 'member'}
			{@render children()}
		{:else}
			<Setting name="For members">
				<p>{about}</p>
				{#if now.kind === 'out'}
					<div class="row">
						<button class="btn" data-size="small" type="button" popovertarget="site-who">
							Sign in
						</button>
						<a class="btn" data-size="small" data-kind="quiet" href={resolve('/group')}>
							The group
						</a>
					</div>
				{:else if now.kind === 'outsider'}
					<div class="row">
						<a class="btn" data-size="small" href={resolve('/group')}>The group</a>
					</div>
				{:else if now.kind === 'unknown'}
					<p class="small muted">{now.error}</p>
				{/if}
			</Setting>
		{/if}
	</div>
</Skeleton>

<style>
	.stack {
		display: grid;
		gap: 16px;
	}

	.waiting {
		display: grid;
		gap: 12px;
		padding: 18px 20px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
