<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';

	/**
	 * Signing in with an atproto account: a handle, then the person's own
	 * server takes over and asks them what to allow. This site never sees
	 * their password.
	 */
	let { label = 'Your handle' }: { label?: string } = $props();

	const uid = $props.id();
	let handle = $state('');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void account.signIn(handle);
	}
</script>

{#if account.mode}
	<form onsubmit={submit}>
		<label class="label" for="{uid}-handle">{label}</label>
		<div class="row">
			<input
				id="{uid}-handle"
				class="field"
				bind:value={handle}
				autocomplete="username"
				autocapitalize="none"
				spellcheck="false"
				inputmode="email"
				placeholder="you.bsky.social"
				required
			/>
			<button
				class="btn"
				data-kind="primary"
				type="submit"
				disabled={!handle.trim() || account.busy}
			>
				{account.busy ? 'Going…' : 'Sign in'}
			</button>
		</div>
		{#if account.error}<p class="small error" role="alert">{account.error}</p>{/if}
		<p class="small muted">
			Any atproto account works, Bluesky or not. Your own server asks you what to let this site do,
			and it never sees your password.
		</p>
	</form>
{:else if account.home}
	<p class="small">
		Signing in works on the site’s own address: <a href={account.home}>{account.home}</a>.
	</p>
{:else}
	<p class="small muted">This copy of the site has no address to sign in at.</p>
{/if}

<style>
	form {
		display: grid;
		gap: 6px;
	}

	.row {
		display: flex;
		gap: 8px;
	}

	.field {
		flex: 1;
		min-width: 0;
	}

	.error {
		color: var(--danger);
	}
</style>
