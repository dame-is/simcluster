<script lang="ts">
	import { untrack, type Component } from 'svelte';
	import { Fetched } from './fetched.svelte.ts';
	import Unloaded from './Unloaded.svelte';

	/**
	 * A component whose code is fetched only once it is wanted, and the line
	 * that says so if it can't be (./fetched.svelte.ts has how it is tried).
	 * `wanted` is whether something in it has been asked for, and `putAway`
	 * makes that false again.
	 *
	 * With `ahead`, it is fetched at once, before anything in it is asked for.
	 * `place` is for what belongs to the page it was asked for on: if that
	 * changes before the code is here, what was asked for is put away.
	 */
	let {
		load,
		wanted,
		putAway,
		ahead = false,
		place
	}: {
		load: () => Promise<{ default: Component }>;
		wanted: boolean;
		putAway: () => void;
		ahead?: boolean;
		place?: string;
	} = $props();

	const fetched = new Fetched(() => load());

	$effect(() => {
		if (wanted) untrack(() => void fetched.ask(() => putAway()));
	});

	$effect(() => {
		if (!ahead) return;
		let here = true;
		void untrack(() => fetched.ahead(() => here));
		return () => (here = false);
	});

	// The rest of the address can change without the page changing.
	const page = $derived(place);
	$effect(() => {
		if (page === undefined) return;
		return () => {
			if (!fetched.code) putAway();
		};
	});

	const Code = $derived(fetched.code?.default);
</script>

{#if Code}
	<Code />
{:else if fetched.failed}
	<Unloaded onclose={() => (fetched.failed = false)} />
{/if}
