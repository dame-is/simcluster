<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { rolesWorn } from '#lib/atproto/roles.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { cardNumber, communityColor } from '#lib/directory/load.ts';
	import type { Directory, Member } from '#lib/directory/members.ts';
	import Tier from '#lib/directory/Tier.svelte';
	import { SETTINGS } from '#lib/place.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import Appearance from './Appearance.svelte';
	import Disc from './Disc.svelte';
	import Logo from './Logo.svelte';
	import { fold, still } from './motion.ts';
	import { display } from './screen.svelte.ts';
	import SheetClose from './SheetClose.svelte';
	import SignIn from './SignIn.svelte';

	/**
	 * What your disc among the site's tools opens (./Header.svelte holds the
	 * popover, and on a phone it is a sheet). Signed out, it is the box for
	 * signing in. Signed in, it is who you are, from the top:
	 *
	 * Your card in small, laid out as the Directory's is
	 * (src/lib/directory/MemberCard.svelte): a band with the site's mark lit
	 * for your community, your number and your label, then your picture, name
	 * and handle, which are the way to your profile (your page in the
	 * Directory, or, when you are not in the list it reads, your profile in the
	 * app you read Bluesky with). Under them, what you are to the group, as
	 * chips: a seal for being a member, and one for each role its host gives
	 * you (src/lib/atproto/roles.ts). The band and the profile are found out
	 * the first time this is opened, so that no page has to load the Directory
	 * for them, and are bones until then.
	 *
	 * Then, for a member, your status and whether members see where you are
	 * (src/lib/settings/PresenceChoice.svelte). Then a list of rows like the
	 * list of places: Settings, the group, and the back room for whoever
	 * moderates. Signing out is last, set apart.
	 *
	 * On a phone the dock has no room for a button for how the site looks, so
	 * that is the first row of the list, signed in or out. It wears the inks of
	 * the palette chosen and names it, and unfolds ./Appearance.svelte under
	 * itself when it is pressed. Putting the sheet away folds it again, so the
	 * sheet opens short.
	 *
	 * `open` says whether the popover is open, `target` is its id, for the
	 * button that puts a sheet away, and `onpick` is called when a row is
	 * followed. `looking` (bound) says whether how the site looks is unfolded,
	 * since what holds this may have to make room for it.
	 */
	let {
		open,
		target,
		onpick,
		looking = $bindable(false)
	}: { open: boolean; target: string; onpick: () => void; looking?: boolean } = $props();

	const id = $props.id();
	const now = $derived(access());
	const roles = $derived(rolesWorn(group.standing?.roles));

	/**
	 * Your entry in the list the Directory reads, with the list: `member` is
	 * null when you are not in it, and `directory` when it could not be read,
	 * which is asked for again the next time this opens.
	 */
	let mine = $state.raw<{ did: string; directory: Directory | null; member: Member | null }>();
	$effect(() => {
		const did = account.did;
		if (!open || !did) return;
		untrack(() => {
			if (mine?.did === did && mine.directory) return;
			void import('#lib/directory/load.ts')
				.then(({ loadDirectory }) => loadDirectory())
				.then(
					(directory) => ({
						directory,
						member: directory.members.find((m) => m.did === did) ?? null
					}),
					() => ({ directory: null, member: null })
				)
				.then((found) => {
					if (account.did === did) mine = { did, ...found };
				});
		});
	});
	/** Undefined until it is known whether you are in the list. */
	const card = $derived.by(() => {
		const did = account.did;
		if (!did || mine?.did !== did) return undefined;
		return mine.directory && mine.member
			? { directory: mine.directory, member: mine.member }
			: null;
	});
	const top = $derived(card ? card.directory.communities.indexOf(card.member.community) : -1);
	const profile = $derived.by(() => {
		const did = account.did;
		if (!did || card === undefined) return undefined;
		return card
			? { href: resolve('/directory/[account]', { account: card.member.slug }), outside: false }
			: { href: client.profile(did), outside: true };
	});

	const palette = $derived(PALETTES.find((p) => p.id === theme.palette)?.name ?? '');
	const shade = $derived(THEMES.find((t) => t.id === theme.choice)?.name ?? '');
	// Put away, it folds how the site looks, so that it opens short again.
	$effect(() => {
		if (!open) looking = false;
	});
	/** Unfolded in a sheet that scrolls: brought into view, at once for anyone who asks for less motion. */
	function unfolded(event: CustomEvent<null>) {
		(event.currentTarget as HTMLElement).scrollIntoView({
			block: 'nearest',
			behavior: still() ? 'auto' : 'smooth'
		});
	}

	/** Whether a row's page is the one open, as the list of places marks its own. */
	const at = (path: string) => (page.url.pathname.startsWith(path) ? 'page' : undefined);
</script>

<!-- How the site looks, where the dock has no button of its own for it: a row that unfolds. -->
{#snippet look(more: boolean)}
	{#if display.phone}
		<li>
			<button
				class="link"
				type="button"
				aria-expanded={looking}
				aria-controls="{id}-look"
				onclick={() => (looking = !looking)}
			>
				<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
				</svg>
				<span>Appearance</span>
				<span class="wears">
					<!-- The chips wear the palette they stand for, as the ones in the list under them do. -->
					<span
						class="chips"
						data-palette={theme.palette}
						data-theme={theme.shade}
						aria-hidden="true"
					>
						<i style:background="var(--data-1)"></i>
						<i style:background="var(--data-2)"></i>
						<i style:background="var(--data-3)"></i>
						<i style:background="var(--data-4)"></i>
					</span>
					<span class="wears-name mono">
						{palette}<span class="sr-only">, {shade.toLowerCase()}</span>
					</span>
				</span>
				<svg class="caret" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<path d="m4 6.25 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
				</svg>
			</button>
			{#if looking}
				<div id="{id}-look" class="look" transition:fold onintroend={unfolded}>
					<Appearance />
					{#if more}
						<a
							class="btn more"
							data-size="small"
							data-kind="quiet"
							href={resolve(SETTINGS.path)}
							onclick={onpick}
						>
							All settings
						</a>
					{/if}
				</div>
			{/if}
		</li>
	{/if}
{/snippet}

{#snippet chevron()}
	<svg class="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path d="m6 3.75 4.25 4.25L6 12.25" fill="none" stroke="currentColor" stroke-width="1.5" />
	</svg>
{/snippet}

{#if account.status === 'in'}
	<header
		class="head"
		style:--c={card ? communityColor(card.directory, card.member.community) : undefined}
	>
		<div class="band mono">
			{#if card === undefined}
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
			<SheetClose {target} />
		</div>

		<!-- Who you are, and the way to your profile: a link once it is known where that is. -->
		{#snippet face()}
			<Disc author={{ id: account.did ?? '', name: account.name }} size={44} />
			<span class="who">
				<span class="name">{account.name}</span>
				{#if account.handle && account.handle !== account.name}
					<span class="small muted mono">@{account.handle}</span>
				{/if}
			</span>
			{#if profile}
				<span class="go small">
					{profile.outside ? `Profile ${client.inApp}` : 'Your profile'}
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
				<i class="bone go" style:--bone-w="5.5em" aria-hidden="true"></i>
			{/if}
		{/snippet}
		{#if profile && !profile.outside}
			<a class="face" href={profile.href} onclick={onpick}>{@render face()}</a>
		{:else if profile}
			<a class="face" href={profile.href} rel="noopener noreferrer" onclick={onpick}>
				{@render face()}
			</a>
		{:else}
			<div class="face">{@render face()}</div>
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
					<span>Member</span>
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
	</header>

	{#if account.stale}
		<div class="stale">
			<p class="small">
				This site now asks for more than your sign-in allows. Sign in again to grant it.
			</p>
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signInAgain()}
			>
				Sign in again
			</button>
		</div>
	{/if}

	{#if now.kind === 'member'}
		<PresenceChoice />
	{/if}

	<ul class="links">
		{@render look(false)}
		<li>
			<a
				class="link"
				href={resolve(SETTINGS.path)}
				aria-current={at(SETTINGS.path)}
				onclick={onpick}
			>
				<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
					<path
						d="M2.5 4.5h6m4 0h1M2.5 11.5h1m4 0h6"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
					/>
					<circle cx="10.5" cy="4.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5" />
					<circle cx="5.5" cy="11.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5" />
				</svg>
				<span>{SETTINGS.name}</span>
				{@render chevron()}
			</a>
		</li>
		<li>
			<a class="link" href={resolve('/group')} aria-current={at('/group')} onclick={onpick}>
				<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
					<circle cx="6" cy="5.25" r="2.25" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path
						d="M1.75 13.25c.25-2.5 1.9-4 4.25-4s4 1.5 4.25 4M10.25 3.1a2.25 2.25 0 0 1 0 4.3M12 9.6c1.35.55 2.1 1.8 2.25 3.65"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
					/>
				</svg>
				<span>The group</span>
				{@render chevron()}
			</a>
		</li>
		{#if moderation.moderates}
			<li>
				<a class="link" href={resolve('/backroom')} aria-current={at('/backroom')} onclick={onpick}>
					<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
						<path
							d="M8 1.9 12.75 3.6v3.9c0 2.9-1.8 5.1-4.75 6.4C5.05 12.6 3.25 10.4 3.25 7.5V3.6z"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linejoin="round"
						/>
					</svg>
					<span>Back room</span>
					{@render chevron()}
				</a>
			</li>
		{/if}
	</ul>

	<div class="foot">
		<button class="link" type="button" disabled={account.busy} onclick={() => account.signOut()}>
			<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
				<path
					d="M6.5 2.75H3.25v10.5H6.5M9.75 5.25 12.5 8l-2.75 2.75M12.5 8H6.25"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linejoin="round"
				/>
			</svg>
			<span>Sign out</span>
		</button>
	</div>
{:else}
	<SignIn framed={false} />
	{#if display.phone}
		<ul class="links">
			{@render look(true)}
		</ul>
	{/if}
{/if}

<style>
	/*
	 * ─── Your card ───
	 * It runs to the edges of what holds it, through the 16px that pads every
	 * panel the tools open, so its band is the head of the panel itself.
	 */
	.head {
		/* Someone the list does not hold has no community's colour: the band is edged like any rule. */
		--c: var(--border-strong);
		--round: calc(var(--radius-card) - var(--edge));
		display: grid;
		gap: 8px;
		margin: -16px -16px 0;
		padding-bottom: 12px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	/* The card's head: the mark, the number, and which label it carries. */
	.band {
		display: flex;
		gap: 8px;
		align-items: center;
		min-height: 36px;
		padding: 0 16px 0 14px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
		background: var(--bg-secondary);
		border-top: 4px solid var(--c);
		border-bottom: var(--edge) solid var(--border-subtle);
		border-radius: var(--round) var(--round) 0 0;
		transition: border-color var(--motion-panel) var(--ease-soft);
		--logo-size: 22px;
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
		margin-left: auto;
	}

	/* Pressed out by its own padding, so that your picture stands on the panel's edge. */
	.face {
		display: flex;
		gap: 12px;
		align-items: center;
		margin: 0 8px;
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
		padding: 0 16px;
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
		padding: 0 16px;
	}

	/* ─── A sign-in that allows less than the site now asks for ─── */

	.stale {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		padding: 10px 12px;
		background: var(--bg-secondary);
		border: var(--edge) solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.stale p {
		flex: 1 1 14em;
	}

	/*
	 * ─── The rows ───
	 * As the list of places has them: what it is, its name, and a chevron for
	 * somewhere to go. Each is pressed out to the side by its own padding.
	 */
	.links {
		display: grid;
		gap: 2px;
		margin-inline: -8px;
	}

	/* The rule over the list, which stops where what is written does and not where the rows reach. */
	.links::before {
		content: '';
		height: var(--edge);
		margin: 0 8px 6px;
		background: var(--border-subtle);
	}

	/* Straight under your card, its rule is rule enough. */
	.head + .links::before {
		display: none;
	}

	.link {
		display: grid;
		grid-auto-flow: column;
		grid-template-columns: 18px minmax(0, 1fr);
		grid-auto-columns: auto;
		gap: 12px;
		align-items: center;
		width: 100%;
		min-height: 40px;
		padding: 0 8px;
		font: inherit;
		font-weight: 600;
		color: var(--text-primary);
		text-align: left;
		text-decoration: none;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.link:hover {
			background: var(--bg-secondary);
		}
	}

	.link[aria-current='page'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.link:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.link > svg:first-child {
		color: var(--text-secondary);
	}

	.chevron,
	.caret {
		color: var(--text-tertiary);
	}

	/* ─── Appearance, on a phone ─── */

	/* What the site is wearing: the palette's four inks on its paper, and its name. */
	.wears {
		display: flex;
		gap: 8px;
		align-items: center;
		min-width: 0;
		margin-right: -4px;
	}

	.chips {
		display: flex;
		flex: none;
		gap: 2px;
		padding: 3px;
		background: var(--bg-primary);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
	}

	.chips i {
		width: 7px;
		height: 14px;
		border-radius: 1px;
	}

	.wears-name {
		overflow: hidden;
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.caret {
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.link[aria-expanded='true'] .caret {
		rotate: 180deg;
	}

	.look {
		display: grid;
		gap: 10px;
		padding: 6px 8px 12px;
	}

	.more {
		justify-self: start;
	}

	/* Signing out is not a place to go: it stands apart, under a rule of its own. */
	.foot {
		margin-top: -4px;
		margin-bottom: -8px;
		padding-top: 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.foot .link {
		width: calc(100% + 16px);
		margin-inline: -8px;
	}

	@media (max-width: 760px) {
		.head {
			--round: calc(var(--radius-dock) - var(--edge));
		}

		.link {
			min-height: 44px;
			font-size: 1.02rem;
		}
	}
</style>
