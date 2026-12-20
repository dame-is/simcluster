<script lang="ts">
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';

	/**
	 * The one way to become someone here: give a name. Shown in the header,
	 * and in a room wherever writing needs to know who is writing.
	 */
	let {
		label = 'What should we call you?',
		action = 'Join in',
		ondone
	}: { label?: string; action?: string; ondone?: () => void } = $props();

	const uid = $props.id();
	let name = $state(store.me?.name ?? '');

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!store.setName(name)) return;
		presence.renamed();
		ondone?.();
	}
</script>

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
		<button class="btn" data-kind="primary" type="submit" disabled={!name.trim()}>{action}</button>
	</div>
</form>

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
