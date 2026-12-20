<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';

	/**
	 * Where writing needs to know who is writing and nobody is yet. In the
	 * practice rooms, that is a name. In the shared rooms, which only members
	 * write in, it is signing in and joining the group instead.
	 */
	let {
		label = 'What should we call you?',
		action = 'Join in',
		ondone
	}: { label?: string; action?: string; ondone?: () => void } = $props();

	const uid = $props.id();
	let name = $state(store.me?.name ?? '');

	/** What the label says writing is for: "join the chat", "reply". */
	const purpose = $derived(label.match(/^Pick a name to (.+)$/)?.[1] ?? 'write here');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!store.setName(name)) return;
		presence.renamed();
		ondone?.();
	}
</script>

{#if store.mode === 'shared'}
	<p class="small">
		Only members write in the shared rooms.
		<a href={resolve('/group')}>
			{account.status === 'in' ? 'Join the group' : 'Sign in and join the group'}
		</a>
		to {purpose}.
	</p>
{:else}
	<form onsubmit={submit}>
		<label class="label" for="{uid}-name">{label}</label>
		<div class="row">
			<input
				id="{uid}-name"
				class="field"
				bind:value={name}
				maxlength="24"
				autocomplete="nickname"
				placeholder="A name or handle"
				required
			/>
			<button class="btn" data-kind="primary" type="submit" disabled={!name.trim()}>
				{action}
			</button>
		</div>
	</form>
{/if}

<style>
	.row {
		display: flex;
		gap: 8px;
	}

	.field {
		flex: 1;
		min-width: 0;
	}
</style>
