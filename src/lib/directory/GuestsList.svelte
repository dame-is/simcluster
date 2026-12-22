<script lang="ts" module>
	import Tabs, { bones as tabBones } from './Tabs.svelte';

	export { bones };
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { faceFor, wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { handleOf, nameOf } from '#lib/atproto/names.svelte.ts';
	import OpenIn from '#lib/clients/OpenIn.svelte';
	import { GROUP_NAME } from '#lib/site.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import Badge from './Badge.svelte';
	import { hostsOf } from './hosts.ts';
	import { dayOf } from './load.ts';
	import type { Directory } from './members.ts';
	import { profiles } from './profiles.svelte.ts';

	/**
	 * The group's guests (src/lib/atproto/guests.ts), each with their pass,
	 * for its members to see. A guest who is looking has their own at the
	 * head, in full, with the day they joined and what being a guest means.
	 *
	 * This is the nearest a guest has to a page in the Directory, whose list
	 * is of the labelled accounts and is public. Who the guests are comes from
	 * the group's member list, which its host gives to members alone, so
	 * anyone else is told only that. Their names and pictures are read as the
	 * rooms read a member's, from their own servers and not from Bluesky's
	 * AppView, which would learn from it who is in the group
	 * (src/lib/atproto/faces.svelte.ts). For the same reason a pass has no
	 * follow button, and leads to their profile in the app the visitor reads
	 * Bluesky with.
	 */
	let { directory }: { directory: Directory } = $props();

	const now = $derived(access());
	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);
	const hostCount = $derived(hostsOf(directory).length);

	/** Your own pass, if you are a guest, whether or not the member list has been read. */
	const mine = $derived(group.isGuest ? account.did : null);
	const others = $derived(
		[...(group.guests ?? [])]
			.filter((did) => did !== mine)
			.sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }))
	);
	/** Whether there is anything to say yet: your own pass needs no list, and a list that failed says so. */
	const ready = $derived(
		now.kind !== 'checking' &&
			(now.kind !== 'member' || !!mine || group.members !== null || group.membersFailed)
	);
	const me = $derived(mine ? profiles.get(mine) : undefined);

	$effect(() => wantFaces(others));

	/**
	 * Bring the pass the address names into view as it arrives: the list is
	 * read after the page is, so there was nothing there for the browser to
	 * go to.
	 */
	const named = (node: HTMLElement) => {
		if (untrack(() => page.url.hash) === `#${node.id}`) node.scrollIntoView();
	};

	// When you joined, from your own confirmation, for your own pass.
	$effect(() => {
		if (!mine) return;
		untrack(() => {
			if (group.confirmedAt === undefined) void group.loadConfirmedAt();
		});
	});
</script>

{#snippet passBones(n: number)}
	<ul class="passes">
		{#each { length: n }, i (i)}
			<li>
				<i class="bone" data-shape="block" style:--bone-w="232px" style:--bone-h="190px"></i>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet bones()}
	{@render tabBones()}
	<div class="lede">
		<i class="bone" style:--bone-w="min(100%, 40em)"></i>
	</div>
	{@render passBones(3)}
{/snippet}

<Tabs accounts={directory.members.length} hosts={hostCount} />

<Skeleton {ready} label={now.kind === 'checking' ? now.text : 'Reading the member list…'}>
	{#snippet bones()}{@render passBones(3)}{/snippet}

	{#if now.kind !== 'member'}
		<div class="lede">
			<p>
				A guest is someone the group has asked in by hand, whether or not they carry one of the
				labels the Directory lists. Who they are is for members of the {groupName} group to see.
			</p>
			<p class="small">
				<a href={resolve('/group')}>
					{now.kind === 'out' ? 'Sign in on the group page' : 'The group page'}
				</a>
			</p>
		</div>
	{:else}
		{#if mine}
			<section class="yours" id={mine} aria-labelledby="your-pass">
				<Badge
					did={mine}
					name={account.name}
					handle={account.handle}
					pronouns={me?.pronouns}
					avatar={me?.avatar}
					member={null}
					joined={dayOf(group.confirmedAt)}
					guest
				/>
				<div class="words">
					<h2 id="your-pass" class="display">Your guest pass</h2>
					<p>
						Someone who runs the {groupName} group asked you in, and your pass opens every members’ room.
						You can write, vote, play and be mentioned in them like anyone else here.
					</p>
					<p>
						The Directory’s list, the Map, the Feed, the Listening room and Crossings are drawn from
						the accounts that carry the simcluster or simfriends label, so you may not find yourself
						in those. That has nothing to do with your pass.
					</p>
					<p class="small muted">Only members can see this page, and who the guests are.</p>
				</div>
			</section>
			{#if others.length}<h3 class="also">Other guests</h3>{/if}
		{:else if group.members}
			<div class="lede">
				<p>
					{others.length
						? 'People the group has asked in by hand. Their passes open every members’ room, the same as a member’s badge does.'
						: 'The group has no guests at the moment.'}
				</p>
				<p class="small muted">Only members can see this page, and who the guests are.</p>
			</div>
		{/if}

		{#if group.members === null && group.membersFailed}
			<p class="failed">
				The member list didn’t load, so the guests can’t be shown.
				<button class="btn" data-size="small" type="button" onclick={() => group.loadMembers()}>
					Try again
				</button>
			</p>
		{/if}

		{#if others.length}
			<ul class="passes">
				{#each others as did (did)}
					<li id={did} {@attach named}>
						<Badge
							{did}
							name={nameOf(did)}
							handle={handleOf(did)}
							avatar={faceFor(did)?.photo}
							member={null}
							guest
							size="small"
							foot={false}
						/>
						<OpenIn {did} small />
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</Skeleton>

<style>
	.lede {
		display: grid;
		gap: var(--u);
		max-width: 62ch;
		margin: var(--u) 0 calc(var(--u) * 3);
		color: var(--text-secondary);
	}

	.failed {
		display: flex;
		flex-wrap: wrap;
		gap: calc(var(--u) * 1.5);
		align-items: center;
		margin: var(--u) 0 calc(var(--u) * 3);
	}

	/* Your own pass, with what it means beside it, or under it where there is no room. */
	.yours {
		display: flex;
		flex-wrap: wrap;
		gap: calc(var(--u) * 3) calc(var(--u) * 4);
		align-items: center;
		margin: calc(var(--u) * 2) 0 calc(var(--u) * 4);
	}

	.words {
		display: grid;
		flex: 1 1 18rem;
		gap: var(--u);
		max-width: 52ch;
	}

	h2 {
		font-size: 1.5rem;
	}

	.also {
		margin-bottom: calc(var(--u) * 2);
	}

	.passes {
		display: flex;
		flex-wrap: wrap;
		gap: calc(var(--u) * 3);
	}

	.passes li {
		display: grid;
		gap: var(--u);
		align-content: start;
		justify-items: start;
	}

	/* Opened from someone's name: their pass clear of the room's name, which stays at the top. */
	.yours,
	.passes li {
		scroll-margin-top: calc(var(--room-top) + var(--u) * 2);
	}
</style>
