<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { filing } from '#lib/forge/filing.svelte.ts';
	import { forge } from '#lib/forge/forge.svelte.ts';
	import ForgeRoom from '#lib/forge/ForgeRoom.svelte';
	import { titleOf, whereOf } from '#lib/forge/where.ts';
	import { roomById } from '#lib/rooms.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('forge')!;
	const where = $derived(whereOf(page.url.searchParams));

	// Reporting a problem or suggesting something is the tour's last thing to
	// try (src/lib/tour/). An issue a member files here ticks it off, with a
	// notice of it.
	$effect(() => {
		const did = account.did;
		const issue = filing.filed;
		if (!did || issue?.author !== did || access().kind !== 'member') return;
		untrack(() => tour.done('suggest', did));
	});

	// One of theirs among the open issues was filed before, here or on
	// Tangled, so it is ticked off without a word. The one just filed is left
	// to the notice above.
	$effect(() => {
		const did = account.did;
		const just = filing.filed?.key;
		const before = forge.open?.some((issue) => issue.author === did && issue.key !== just);
		if (!did || !before || access().kind !== 'member') return;
		untrack(() => tour.done('suggest', did, true));
	});
</script>

<RoomShell {room} title={titleOf(where)}>
	<ForgeRoom {where} />
</RoomShell>
