<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { faceFor } from '#lib/atproto/faces.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { rolesWorn } from '#lib/atproto/roles.ts';
	import { count, initials, inkColor, inkFor, onInk } from '#lib/data/text.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import { findMembers } from './backroom.ts';

	/**
	 * The back room's member list (src/routes/backroom), for whoever may put a
	 * member out: everyone in the group by name, with their handle and their
	 * roles, a box that finds one in a long list (`findMembers` in
	 * ./backroom.ts), and Put out, for someone signed in as the group.
	 *
	 * Put out asks first. The question opens in the member's own row, and the
	 * button that does it is not where the first one was, so two presses in
	 * one place put nobody out.
	 *
	 * A member's disc is their picture where the site already has it and their
	 * initials otherwise: nobody's server is asked for a face to fill the list.
	 * The page reads the list itself, so that it can count the members
	 * whichever of its parts is open.
	 */

	/** With this many members or more, there is a box to find one. */
	const FIND_FROM = 8;

	const uid = $props.id();
	const asGroup = $derived(moderation.asGroup);
	const everyone = $derived(
		(group.members ?? []).map((member) => ({ ...member, name: nameOf(member.did) }))
	);
	let typed = $state('');
	const found = $derived(findMembers(everyone, typed));

	/** The member Put out was pressed for, by DID. */
	let asked = $state<string | null>(null);
	/** The member being asked about: someone who has gone from the list, or the sign-in as the group ending, takes the question with them. */
	const asking = $derived(
		asked && asGroup && everyone.some((member) => member.did === asked) ? asked : null
	);
	/** A picture that failed to load, so its initials show instead. */
	let broken = $state<string[]>([]);

	async function putOut(did: string) {
		if (await moderation.eject(did)) asked = null;
	}
</script>

<section class="part" aria-labelledby="{uid}-title">
	<div class="head">
		<h2 id="{uid}-title">Members</h2>
		{#if group.members}
			<p class="small muted mono" aria-live="polite">
				{typed.trim()
					? `${found.length.toLocaleString()} of ${everyone.length.toLocaleString()}`
					: count(everyone.length, 'member')}
			</p>
		{/if}
	</div>

	{#if group.members === null}
		{#if group.membersFailed}
			<div class="card box">
				<p class="error" role="alert">The member list could not be read.</p>
				<div class="row">
					<button class="btn" data-size="small" type="button" onclick={() => group.loadMembers()}>
						Try again
					</button>
				</div>
			</div>
		{:else}
			<ul class="card list" role="status">
				<li class="sr-only">Reading the member list…</li>
				{#each [9, 6.5, 11, 7.5, 8.5, 6] as w, i (i)}
					<li class="member" aria-hidden="true">
						<i class="bone" data-shape="disc" style:--bone-s="32px"></i>
						<span class="who">
							<i class="bone" style:--bone-w="{w}em"></i>
							<i class="bone small" style:--bone-w="{w + 3}em"></i>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		{#if everyone.length >= FIND_FROM}
			<div>
				<label class="sr-only" for="{uid}-find">Find a member by name or handle</label>
				<input
					id="{uid}-find"
					class="field"
					type="search"
					placeholder="Find a member"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					bind:value={typed}
				/>
			</div>
		{/if}

		{#if found.length}
			<ul class="card list">
				{#each found as member (member.did)}
					{const you = $derived(member.did === account.did)}
					{const roles = $derived(rolesWorn(member.roles))}
					{const picture = $derived(faceFor(member.did)?.avatar)}
					<li class="member">
						<span
							class="disc"
							style:--c={inkColor(inkFor(member.did))}
							style:--on={onInk(inkFor(member.did))}
							aria-hidden="true"
						>
							{#if picture && !broken.includes(picture)}
								<img
									src={picture}
									alt=""
									width="32"
									height="32"
									loading="lazy"
									decoding="async"
									referrerpolicy="no-referrer"
									onerror={() => broken.push(picture)}
								/>
							{:else}
								{initials(member.name)}
							{/if}
						</span>
						<span class="who">
							<PeekButton did={member.did} name={member.name} class="named">
								<span class="name">{member.name}</span>
							</PeekButton>
							{#if member.handle && member.handle !== member.name}
								<span class="handle mono" title="@{member.handle}">@{member.handle}</span>
							{/if}
							{#if roles.length}
								<span class="roles">
									{#each roles as role (role)}<span class="pill">{role}</span>{/each}
								</span>
							{/if}
						</span>
						{#if you}
							<span class="small muted">You</span>
						{:else if asGroup}
							<button
								class="btn"
								data-kind="quiet"
								data-size="small"
								type="button"
								aria-expanded={asking === member.did}
								aria-controls="{uid}-ask-{member.did}"
								disabled={moderation.busy}
								onclick={() => (asked = asking === member.did ? null : member.did)}
							>
								Put out
							</button>
						{/if}
						{#if asking === member.did}
							<div id="{uid}-ask-{member.did}" class="ask" transition:fold>
								<p>
									Put <strong>{member.name}</strong> out of the group? They can’t read or write in the
									group’s spaces after that, and only an invitation brings them back.
								</p>
								<div class="row">
									<button
										class="btn danger"
										data-size="small"
										type="button"
										disabled={moderation.busy}
										onclick={() => putOut(member.did)}
									>
										{moderation.busy ? 'Putting them out…' : 'Put them out'}
									</button>
									<button
										class="btn"
										data-kind="quiet"
										data-size="small"
										type="button"
										onclick={() => (asked = null)}
									>
										Keep them
									</button>
								</div>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="card box">
				{typed.trim()
					? `Nobody in the group has “${typed.trim()}” in their name or handle.`
					: 'The group has no members.'}
			</p>
		{/if}

		<p class="small muted">
			Putting someone out ends their membership, and what they wrote leaves the rooms with them.{asGroup
				? ''
				: ' Sign in as the group to do it.'}
		</p>
	{/if}
</section>

<style>
	.part {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		align-items: baseline;
		justify-content: space-between;
		min-height: 40px;
		align-content: center;
	}

	h2 {
		font-size: 1.15rem;
	}

	.box {
		display: grid;
		gap: 10px;
		padding: 14px 18px;
		color: var(--text-secondary);
	}

	.error {
		color: var(--danger);
	}

	.list {
		padding: 4px 18px;
	}

	/*
	 * A row: the disc, who it is, and Put out at its end. The name and the
	 * handle are each cut short on one line, so a long one can never push the
	 * row wider than the card. The question takes a line of its own under them.
	 */
	.member {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 4px 12px;
		align-items: center;
		padding: 10px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.member:first-child,
	.sr-only + .member {
		border-top: 0;
	}

	.disc {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		overflow: hidden;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--on);
		background: var(--c);
		border-radius: 50%;
	}

	.disc img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.who {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		justify-items: start;
		min-width: 0;
	}

	.who :global(.named) {
		max-width: 100%;
	}

	.name {
		display: block;
		overflow: hidden;
		font-weight: 600;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.handle {
		max-width: 100%;
		overflow: hidden;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.roles {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: 4px;
	}

	.ask {
		display: grid;
		grid-column: 2 / -1;
		gap: 10px;
		padding: 12px 14px;
		margin: 4px 0;
		font-size: 0.94rem;
		background: var(--danger-soft);
		border: var(--edge) solid var(--danger-border);
		border-radius: var(--radius-control);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.danger {
		color: var(--danger);
		background: var(--bg-elevated);
		border-color: var(--danger-border);
	}

	@media (hover: hover) {
		.danger:hover {
			color: var(--danger);
			background: var(--bg-secondary);
			border-color: var(--danger);
		}
	}

	@media (max-width: 760px) {
		.list {
			padding: 2px 14px;
		}

		/* The question is as wide as the card, since a phone has little to spare beside the disc. */
		.ask {
			grid-column: 1 / -1;
		}
	}
</style>
