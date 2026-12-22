<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { SETTINGS } from '#lib/place.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import Appearance from './Appearance.svelte';
	import { fades } from './fades.ts';
	import { fold, still } from './motion.ts';
	import { display } from './screen.svelte.ts';
	import SheetClose from './SheetClose.svelte';
	import SignIn from './SignIn.svelte';
	import YourCard from './YourCard.svelte';

	/**
	 * What your disc among the site's tools opens (./Header.svelte holds the
	 * popover, and on a phone it is a sheet). Signed out, it is the box for
	 * signing in. Signed in, it is who you are, from the top:
	 *
	 * Your card in small (./YourCard.svelte): a band with the site's mark lit
	 * for your community, your number and your label, then your picture, name
	 * and handle, which are the way to your profile, and under them what you
	 * are to the group, as chips. The overview and the group's page show the
	 * same card.
	 *
	 * The band stays put, with the way to put a sheet away at its end, and
	 * everything under it is one box that scrolls when the window is too short
	 * for it, fading at an edge with more past it (./fades.ts). What holds
	 * this keeps the edge and the shadow, and gives it no padding of its own.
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
	<div class="top">
		<YourCard part="band" {open}>
			<SheetClose {target} />
		</YourCard>
	</div>

	<div class="scroll" data-rows {@attach fades}>
		<header class="head">
			<YourCard part="face" {open} {onpick} />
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
						<circle
							cx="6"
							cy="5.25"
							r="2.25"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
						/>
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
					<a
						class="link"
						href={resolve('/backroom')}
						aria-current={at('/backroom')}
						onclick={onpick}
					>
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
	</div>
{:else}
	<!-- Until it is unfolded and scrolls, the box lets the handle suggestions hang below it. -->
	<div class="scroll" data-rows data-loose={looking ? undefined : ''} {@attach fades}>
		<SignIn framed={false} />
		{#if display.phone}
			<ul class="links">
				{@render look(true)}
			</ul>
		{/if}
	</div>
{/if}

<style>
	/*
	 * ─── Your card ───
	 * Its band is the head of the panel itself, edge to edge, and stays put,
	 * rounded as the panel is.
	 */
	.top {
		flex: none;
		--you-round: calc(var(--radius-card) - var(--edge));
	}

	/*
	 * The way to put the sheet away: its cross ends where what is written
	 * under the band ends, and the rest of the button reaches past it to the
	 * sheet's edge and over the band's whole height, to be easy to press. The
	 * cross is the middle 8px of a button 40px wide, so it ends 16px short of
	 * the button's own end.
	 */
	.top :global(.shut) {
		align-self: stretch;
		width: 40px;
		min-height: 0;
		margin: 0 -16px 0 0;
	}

	/*
	 * Everything under the band. It is what scrolls, where the window is too
	 * short for it, so that the panel keeps its edge and its shadow while this
	 * fades where there is more (./fades.ts).
	 */
	.scroll {
		display: grid;
		gap: 12px;
		min-height: 0;
		padding: 16px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.scroll[data-loose] {
		overflow: visible;
	}

	/* Your picture, name and standing: they run to the panel's edges, through its padding. */
	.head {
		margin: -10px -16px 0;
		padding-bottom: 10px;
		border-bottom: var(--edge) solid var(--border-subtle);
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
		/* A sheet's band is a hair taller, for the button at its end. */
		.top {
			--you-round: calc(var(--radius-dock) - var(--edge));
			--you-band: 44px;
			--you-mark: 24px;
		}

		.link {
			min-height: 44px;
			font-size: 1.02rem;
		}
	}
</style>
