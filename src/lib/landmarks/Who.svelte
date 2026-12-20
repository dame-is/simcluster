<script lang="ts">
	import Avatar from '#lib/directory/Avatar.svelte';
	import { asksForPrivacy, profiles, shown } from '#lib/directory/profiles.svelte.ts';
	import { personLink, type Members } from './directory.ts';

	/**
	 * Someone named in a landmark: their picture, name and handle, read live
	 * from Bluesky, linking to their page in the Directory when it has one.
	 * The handle the landmark recorded stands in until the profile arrives,
	 * and stays alone for someone who asks not to be shown.
	 */
	let {
		did,
		handle,
		members,
		size = 32,
		line = true
	}: {
		did: string;
		handle: string;
		members?: Members;
		size?: number;
		/** Name and handle on one line, or the name over the handle. */
		line?: boolean;
	} = $props();

	const raw = $derived(profiles.get(did));
	const profile = $derived(shown(raw));
	const at = $derived(profile?.handle ?? handle);
	const name = $derived(asksForPrivacy(raw) ? at : profile?.displayName?.trim() || at);
	const external = $derived(!members?.has(did));
</script>

<a
	class={['who', { stack: !line }]}
	href={personLink(members, did)}
	rel={external ? 'noopener noreferrer' : undefined}
>
	<Avatar {did} {name} src={profile?.avatar} {size} />
	<span class="names">
		<span class="name">{name}</span>
		{#if name !== at}<span class="handle mono">@{at}</span>{/if}
	</span>
</a>

<style>
	.who {
		display: inline-flex;
		gap: 10px;
		align-items: center;
		min-width: 0;
		max-width: 100%;
		color: var(--text-primary);
		text-decoration: none;
	}

	.who:hover .name {
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.names {
		display: flex;
		gap: 0 8px;
		align-items: baseline;
		min-width: 0;
	}

	.stack .names {
		flex-direction: column;
		align-items: start;
		line-height: 1.25;
	}

	.name,
	.handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 100%;
	}

	.name {
		font-weight: 650;
	}

	.handle {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}
</style>
