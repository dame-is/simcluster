<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { GUEST_ROLE } from '#lib/atproto/guests.ts';
	import { rolesWorn } from '#lib/atproto/roles.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { cardNumber, communityColor } from '#lib/directory/load.ts';
	import { mine } from '#lib/directory/mine.svelte.ts';
	import { passHref } from '#lib/directory/passes.ts';
	import Tier from '#lib/directory/Tier.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import Disc from './Disc.svelte';
	import Logo from './Logo.svelte';

	/**
	 * Your card in small, for whoever is signed in, laid out as the
	 * Directory's is (src/lib/directory/MemberCard.svelte): a band with the
	 * site's mark lit for your community, your number and your label, then
	 * your picture, name and handle, which are the way to your profile (your
	 * page in the Directory, or, when you are not in the list it reads, your
	 * profile in the app you read Bluesky with). Under them, what you are to
	 * the group, as chips: a seal for being a member, and one for each role its
	 * host gives you (src/lib/atproto/roles.ts). Someone signed in who is not a
	 * member is told in a line what that means for them instead.
	 *
	 * A guest (src/lib/atproto/guests.ts) has "Guest" on the seal, and their
	 * band is their guest pass's: the four inks along its top, and "Guest
	 * pass" where a number and a label would be. The way to their profile is
	 * the way to their pass, unless they are in the Directory's list too.
	 *
	 * Three places show it. The account menu (./AccountMenu.svelte) takes the
	 * two halves apart, the band as the head of its panel and the rest in the
	 * box that scrolls under it, so `part` asks for one of them. The overview
	 * (./Overview.svelte) shows the whole card in a frame, and `small` for its
	 * narrow column: a smaller picture, and an arrow where the words "Your
	 * profile" would be. The group's page (src/routes/group) shows the face
	 * and the chips on a card of its own.
	 *
	 * The band and the way to your profile come from the Directory's list
	 * (src/lib/directory/mine.svelte.ts), which is read the first time this is
	 * on the screen (`open`), and they are bones until then.
	 *
	 * What holds it says how far its words stand in from its edges with
	 * `--you-inset` (16px unless told), how tall the band is with `--you-band`,
	 * how large the mark is with `--you-mark`, and how round the band's upper
	 * corners are with `--you-round`. `onpick` is called when the way to your
	 * profile is followed, and `children` stand at the end of the band.
	 */
	let {
		part,
		open = true,
		small = false,
		onpick,
		children
	}: {
		part?: 'band' | 'face';
		open?: boolean;
		small?: boolean;
		onpick?: () => void;
		children?: Snippet;
	} = $props();

	const now = $derived(access());
	const guest = $derived(group.isGuest);
	/** The chips after the seal, which says member or guest itself. */
	const roles = $derived(
		rolesWorn(group.standing?.roles).filter((role) => !guest || role !== GUEST_ROLE)
	);

	$effect(() => {
		if (open && account.did) untrack(() => mine.look());
	});
	const card = $derived(mine.card);
	const top = $derived(card ? card.directory.communities.indexOf(card.member.community) : -1);
	const profile = $derived.by(() => {
		const did = account.did;
		if (!did || card === undefined) return undefined;
		if (card) {
			const href = resolve('/directory/[account]', { account: card.member.slug });
			return { href, outside: false, says: 'Your profile' };
		}
		if (guest) return { href: passHref(did), outside: false, says: 'Your guest pass' };
		return { href: client.profile(did), outside: true, says: `Profile ${client.inApp}` };
	});
</script>

{#snippet band()}
	<div
		class="band mono"
		data-guest={guest ? '' : undefined}
		style:--c={card && !guest ? communityColor(card.directory, card.member.community) : undefined}
	>
		{#if guest}
			<Logo />
			<span class="issuer display">{SITE_NAME}</span>
			<span class="pass">Guest pass</span>
		{:else if card === undefined}
			<i class="bone" data-shape="disc" style:--bone-s="22px" aria-hidden="true"></i>
			<i class="bone" style:--bone-w="4.5em" aria-hidden="true"></i>
			<span class="carries">
				<i class="bone" style:--bone-w="6em" aria-hidden="true"></i>
			</span>
		{:else if card}
			<Logo lit={top < 0 ? undefined : top} />
			<span class="no">
				<span class="k" aria-hidden="true">No.</span>
				<span class="sr-only">Your card: number</span>
				{cardNumber(card.member.number)}
			</span>
			<span class="carries">
				<span class="sr-only">Label:</span>
				<Tier directory={card.directory} member={card.member} />
			</span>
		{:else}
			<Logo />
			<span class="issuer display">{SITE_NAME}</span>
		{/if}
		{@render children?.()}
	</div>
{/snippet}

<!-- Who you are, and the way to your profile: a link once it is known where that is. -->
{#snippet who()}
	<Disc author={{ id: account.did ?? '', name: account.name }} size={small ? 36 : 44} />
	<span class="who">
		<span class="name">{account.name}</span>
		{#if account.handle && account.handle !== account.name}
			<span class="small muted mono">@{account.handle}</span>
		{/if}
	</span>
	{#if profile}
		<span class="go small">
			{#if small}
				<span class="sr-only">{profile.says}</span>
			{:else}
				{profile.says}
			{/if}
			<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
				{#if profile.outside}
					<path
						d="M6 3.5h6.5V10M12.25 3.75 4 12"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
					/>
				{:else}
					<path
						d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
					/>
				{/if}
			</svg>
		</span>
	{:else}
		<i class="bone go" style:--bone-w={small ? '1em' : '5.5em'} aria-hidden="true"></i>
	{/if}
{/snippet}

{#snippet rest()}
	<div class="rest">
		{#if profile && !profile.outside}
			<a class="face" href={profile.href} onclick={onpick}>{@render who()}</a>
		{:else if profile}
			<a class="face" href={profile.href} rel="noopener noreferrer" onclick={onpick}>
				{@render who()}
			</a>
		{:else}
			<div class="face">{@render who()}</div>
		{/if}

		{#if now.kind === 'member'}
			<ul class="roles" aria-label="What you are to the group">
				<li class="pill in">
					<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
						<circle cx="6" cy="6" r="6" fill="currentColor" />
						<path
							d="m3.3 6.2 1.9 1.9 3.6-3.8"
							fill="none"
							stroke="var(--bg-elevated)"
							stroke-width="1.6"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
					<span>{guest ? 'Guest' : 'Member'}</span>
				</li>
				{#each roles as role (role)}
					<li class="pill">{role}</li>
				{/each}
			</ul>
		{:else if now.kind === 'outsider'}
			<p class="small standing">
				The members’ rooms open once you’re in the group.
				{group.invites.length ? 'You have an invitation waiting.' : ''}
			</p>
		{:else if now.kind === 'unknown'}
			<p class="small standing">{now.error}</p>
		{:else if now.kind === 'checking'}
			<p class="small muted standing">{now.text}</p>
		{/if}
	</div>
{/snippet}

{#if account.status === 'in'}
	{#if part === 'band'}
		{@render band()}
	{:else if part === 'face'}
		{@render rest()}
	{:else}
		<div class="card frame">
			{@render band()}
			{@render rest()}
		</div>
	{/if}
{/if}

<style>
	/* The whole card, on an edge of its own: the band's colour runs along its top. */
	.frame {
		min-width: 0;
		overflow: hidden;
	}

	.frame .rest {
		padding: 6px 0 12px;
	}

	/*
	 * ─── The band ───
	 * The mark, the number, and which label the card carries. They stand in
	 * from its ends as far as what is written under it does, so the mark is
	 * over your picture.
	 */
	.band {
		/* Someone the list does not hold has no community's colour: the band is edged like any rule. */
		--c: var(--border-strong);
		--inset: var(--you-inset, 16px);
		--round: var(--you-round, 0px);
		display: flex;
		flex: none;
		gap: 8px;
		align-items: center;
		min-height: var(--you-band, 40px);
		padding: 0 var(--inset);
		font-size: calc(0.76rem * var(--mono-scale));
		line-height: 1;
		color: var(--text-tertiary);
		background: var(--bg-secondary);
		border-top: 4px solid var(--c);
		border-bottom: var(--edge) solid var(--border-subtle);
		border-radius: var(--round) var(--round) 0 0;
		transition: border-color var(--motion-panel) var(--ease-soft);
		--logo-size: var(--you-mark, 22px);
	}

	/*
	 * A guest's is edged in all four inks, slanted, as their pass is
	 * (src/lib/directory/Badge.svelte). They are drawn under a clear edge, so
	 * that they follow the band's round corners, and the band's own colour is
	 * laid over them from the foot of that edge (4px) down.
	 */
	.band[data-guest] {
		background:
			linear-gradient(var(--bg-secondary) 0 0) 0 4px no-repeat border-box,
			repeating-linear-gradient(
					115deg,
					var(--data-1) 0 14px,
					var(--data-2) 14px 28px,
					var(--data-3) 28px 42px,
					var(--data-4) 42px 56px
				)
				border-box;
		border-top-color: transparent;
	}

	.pass {
		font-weight: 700;
		color: var(--text-primary);
		white-space: nowrap;
	}

	.no {
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-primary);
	}

	.k {
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* The site's name, for someone with no number: whatever follows it goes to the far end. */
	.issuer {
		margin-right: auto;
		font-size: 0.95rem;
		color: var(--text-primary);
	}

	.carries {
		display: inline-flex;
		min-width: 0;
		margin-left: auto;
	}

	/* ─── Your picture, name and standing ─── */

	.rest {
		--inset: var(--you-inset, 16px);
		display: grid;
		gap: 8px;
		min-width: 0;
	}

	/* Pressed out by its own padding, so that your picture stands where what is written does. */
	.face {
		display: flex;
		gap: 12px;
		align-items: center;
		min-width: 0;
		margin: 0 calc(var(--inset) - 8px);
		padding: 6px 8px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		a.face:hover {
			background: var(--bg-secondary);
		}
	}

	.who {
		display: grid;
		flex: 1;
		min-width: 0;
		line-height: 1.3;
	}

	.who > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.name {
		font-size: 1.06rem;
		font-weight: 700;
	}

	.go {
		display: inline-flex;
		flex: none;
		gap: 4px;
		align-items: center;
		font-weight: 600;
		color: var(--text-accent);
	}

	.roles {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding: 0 var(--inset);
	}

	.roles .pill {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* Being in the group, ahead of the roles: a seal in the accent, and the word in full ink. */
	.in {
		font-weight: 600;
		color: var(--text-primary);
		border-color: var(--border-strong);
	}

	.in svg {
		flex: none;
		color: var(--text-accent);
	}

	.standing {
		padding: 0 var(--inset);
	}
</style>
