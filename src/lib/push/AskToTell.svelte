<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { push } from './push.svelte.ts';

	/**
	 * Under the box a member writes in, once they have written something about
	 * somebody and their sign-in doesn't let the site have them told
	 * (./push.svelte.ts, `untold`): it offers to turn that on, once. Every
	 * sign-in since 23 December 2026 asks for the permission, so this is for
	 * sign-ins from before then and for anyone who turned it down.
	 *
	 * Turning it on leaves the page, for the person's server to ask them, so
	 * whoever draws this leaves it out while there is something half written in
	 * the box.
	 */
</script>

{#if account.pushing === 'no' && push.untold.length}
	<p class="small ask" role="status">
		<span>Notify people when you mention them?</span>
		<button class="btn" data-size="small" type="button" onclick={() => account.allowPushing()}>
			Turn on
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
		margin-right: auto;
	}

	/* A phone has no room for both buttons beside it. */
	@media (max-width: 760px) {
		.ask span {
			flex-basis: 100%;
		}
	}
</style>
