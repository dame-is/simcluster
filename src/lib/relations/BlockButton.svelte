<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { ownRecord } from './read.ts';
	import { relations } from './relations.svelte.ts';

	/**
	 * Block an account on Bluesky, or unblock it. Blocking asks to be pressed
	 * twice, with what it does said between the two presses, the way leaving
	 * the group does. A block that comes from a moderation list is undone on
	 * the list, not here, so for one of those there is no button.
	 */
	let { did, handle, small = true }: { did: string; handle: string; small?: boolean } = $props();

	const signedIn = $derived(account.status === 'in' && !!account.did);
	const self = $derived(account.did === did);

	$effect(() => {
		if (signedIn && !self) relations.want([did]);
	});

	const relation = $derived(relations.get(did));
	const busy = $derived(relations.busy(did));
	/** Signed in, but not allowed to block from here: the page around it offers to allow it. */
	const unallowed = $derived(account.stale || account.following === 'no');
	let asking = $state(false);

	function press() {
		if (!asking) {
			asking = true;
			return;
		}
		asking = false;
		void relations.block(did);
	}
</script>

{#if signedIn && !self}
	{#if relation?.blocking}
		<button
			class="btn"
			type="button"
			data-size={small ? 'small' : undefined}
			disabled={unallowed || busy || !ownRecord(relation, 'block', account.did ?? '')}
			aria-busy={busy ? 'true' : undefined}
			onclick={() => relations.unblock(did)}
		>
			Unblock<span class="sr-only"> @{handle}</span>
		</button>
	{:else if !relation?.blockingByList}
		<button
			class="btn block"
			type="button"
			data-size={small ? 'small' : undefined}
			data-asking={asking ? '' : undefined}
			disabled={unallowed || !relation || busy}
			aria-busy={busy ? 'true' : undefined}
			aria-describedby={asking ? `block-why-${did}` : undefined}
			onclick={press}
		>
			{asking ? 'Press again to block' : 'Block'}<span class="sr-only"> @{handle}</span>
		</button>
		{#if asking}
			<button
				class="btn"
				type="button"
				data-size={small ? 'small' : undefined}
				data-kind="quiet"
				onclick={() => (asking = false)}
			>
				Cancel
			</button>
			<p class="why small" id="block-why-{did}">
				<span>
					They won’t be able to reply to you, mention you or otherwise interact with you on Bluesky,
					and you won’t see their posts. Blocks are public.
				</span>
			</p>
		{/if}
	{/if}
{/if}

<style>
	.block[data-asking] {
		color: var(--danger);
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}

	/* The parent row wraps; this takes a line of its own, under everything in it. */
	.why {
		flex: 1 1 100%;
		order: 1;
		color: var(--text-secondary);
	}

	.why span {
		display: block;
		max-width: 52ch;
	}
</style>
