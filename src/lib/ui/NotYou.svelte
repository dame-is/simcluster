<script lang="ts">
	/**
	 * The way out for someone signed in with another account than they meant:
	 * a few small words beside the button that matters, where the site has just
	 * greeted them by name and has nothing more to open to them. That is a
	 * locked room (./Locked.svelte) and Home's panel
	 * (src/lib/floor/Inspector.svelte). The account menu has it everywhere else.
	 */
	import { account } from '#lib/atproto/account.svelte.ts';
</script>

<button type="button" disabled={account.busy} onclick={() => account.signOut()}>
	Not you? <span>Sign out</span>
</button>

<style>
	button {
		padding: 8px 4px;
		font-size: 0.86rem;
		color: var(--text-secondary);
		background: none;
		border: 0;
		cursor: pointer;
	}

	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	span {
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 0.18em;
	}
</style>
