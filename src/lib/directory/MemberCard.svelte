<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from './cards/Badge.svelte';
	import Seal from './cards/Seal.svelte';
	import Strip from './cards/Strip.svelte';
	import Stub from './cards/Stub.svelte';
	import { cardLook } from './look.svelte.ts';
	import type { Directory, Member } from './members.ts';
	import { profiles, shown } from './profiles.svelte.ts';

	/**
	 * One account as a small card that opens its page. Which drawing of the
	 * card is used is still being chosen (look.svelte.ts); each is given the
	 * same things: the account, and its name and picture from Bluesky where
	 * those have arrived.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const profile = $derived(shown(profiles.get(member.did)));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const Card = $derived({ strip: Strip, stub: Stub, badge: Badge, seal: Seal }[cardLook.current]);
</script>

<Card
	{directory}
	{member}
	{name}
	avatar={profile?.avatar}
	href={resolve('/directory/[account]', { account: member.slug })}
/>
