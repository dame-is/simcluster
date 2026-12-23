<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { whoLine } from '#lib/notifications/notes.ts';
	import { push } from './push.svelte.ts';

	/**
	 * Under the box a member writes in, once they have written something about
	 * somebody and their sign-in doesn't let the site have them told
	 * (./push.svelte.ts, `untold`): it says so and offers to allow it, once.
	 * Every sign-in since 23 December 2026 asks for the permission, so this is
	 * for sign-ins from before then and for anyone who turned it down.
	 *
	 * Allowing it leaves the page, so whoever draws this leaves it out while
	 * there is something half written in the box.
	 */

	const who = $derived(whoLine([...new Set(push.untold.map(({ to }) => nameOf(to)))]));
</script>

{#if account.pushing === 'no' && push.untold.length}
	<p class="small ask" role="status">
		<span>
			{who} will find that in the bell next time they’re here, but can’t be sent a notification: your
			sign-in doesn’t let the site ask {account.server ?? 'your server'} for proof that it was you.
		</span>
		<button class="btn" data-size="small" type="button" onclick={() => account.allowPushing()}>
			Allow it
		</button>
		<button
			class="btn"
			data-size="small"
			data-kind="quiet"
			type="button"
			onclick={() => push.dontAsk()}
		>
			No thanks
		</button>
	</p>
{/if}

<style>
	.ask {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 8px;
		align-items: center;
		margin: 0;
	}

	.ask span {
		flex: 1 1 22em;
	}
</style>
