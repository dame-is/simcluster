<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { access, locked } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { FLOOR_NAME, PAGES, placeFor } from '#lib/place.ts';
	import { ROOMS, subColor, subroomsOf } from '#lib/rooms.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import { busy } from './busy.svelte.ts';
	import Disc from './Disc.svelte';
	import { dock } from './dock.svelte.ts';
	import Lock from './Lock.svelte';
	import Logo from './Logo.svelte';
	import { display } from './screen.svelte.ts';
	import SignIn from './SignIn.svelte';

	/**
	 * The site's bar, and the one place its way-finding lives. Along the top
	 * of a wide window; on a phone, a dock along the bottom, where a thumb
	 * reaches.
	 *
	 * It holds two things for getting about. Up goes one level up from here:
	 * out of a thread to the forum, out of a room to the floor. Beside it is
	 * where you are, which opens the list of everywhere there is to go. The
	 * floor is the picture of that list, so the rooms are not also spelled out
	 * along the bar.
	 *
	 * On a phone the dock also carries the page's own tools, in a strip above
	 * the way-finding (dock.svelte.ts), so that they are in reach as well.
	 */

	const place = $derived(placeFor(page.url.pathname, page.url.search, clock.now));
	const now = $derived(access());
	const people = $derived(presence.people);
	const memberLine = $derived.by(() => {
		const roles = group.standing?.roles.filter((role) => role !== 'member') ?? [];
		const name = group.face?.displayName ?? 'the group';
		return `You are a member of ${name}${roles.length ? ` (${roles.join(', ')})` : ''}.`;
	});

	const paletteName = $derived(PALETTES.find((p) => p.id === theme.palette)?.name ?? '');
	const themeName = $derived(THEMES.find((t) => t.id === theme.choice)?.name ?? '');

	let go = $state<HTMLElement>();
	let who = $state<HTMLElement>();
	let look = $state<HTMLElement>();
	let placeButton = $state<HTMLElement>();

	// The list of places opens under the button that asked for it.
	function anchor() {
		const left = placeButton?.getBoundingClientRect().left;
		if (left !== undefined) go?.style.setProperty('--x', `${Math.round(left)}px`);
	}

	const shut = () => {
		for (const pop of [go, who, look]) if (pop?.matches(':popover-open')) pop.hidePopover();
	};
	// Going somewhere puts away whatever was open.
	afterNavigate(shut);

	// Back from allowing posting at their server: the composer opens again, with the draft.
	$effect(() => {
		if (account.status === 'in') composer.resume();
	});

	// Where the page already holds the box for signing in, the button leads
	// to it, so that there are never two of them on the screen.
	function toForm(event: MouseEvent) {
		const form = document.querySelector<HTMLElement>('main [data-signin]');
		if (account.status === 'in' || !form?.getClientRects().length) return;
		event.preventDefault();
		form.scrollIntoView({ block: 'center' });
		form.querySelector<HTMLElement>('input, .go')?.focus({ preventScroll: true });
	}
</script>

{#snippet appearance()}
	<div class="shades" role="group" aria-label="Light or dark">
		{#each THEMES as t (t.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={theme.choice === t.id}
				onclick={() => theme.set(t.id)}
			>
				{t.name}
			</button>
		{/each}
	</div>
	<ul class="palettes" aria-label="Palette">
		{#each PALETTES as p (p.id)}
			<li>
				<button
					class="palette"
					type="button"
					aria-pressed={theme.palette === p.id}
					onclick={() => theme.setPalette(p.id)}
				>
					<!-- The chips wear the palette they stand for, whatever the page is wearing. -->
					<span class="chips" data-palette={p.id} data-theme={theme.shade} aria-hidden="true">
						<i style:background="var(--data-1)"></i>
						<i style:background="var(--data-2)"></i>
						<i style:background="var(--data-3)"></i>
						<i style:background="var(--data-4)"></i>
					</span>
					<span class="palette-name">{p.name}</span>
					<span class="palette-about">{p.about}</span>
				</button>
			</li>
		{/each}
	</ul>
{/snippet}

<a class="skip" href="#main">Skip to the page</a>

<!-- A phone's page runs on under the dock. This keeps its last lines from showing round it. -->
<div class="fade" aria-hidden="true"></div>

<div class="dock">
	{#if display.phone && dock.tools}
		<div
			class="dock-strip"
			role="toolbar"
			aria-label={dock.label}
			data-room={place.room ? '' : undefined}
			style:--room={place.room?.color}
		>
			{@render dock.tools()}
		</div>
	{/if}
	<header class="site" data-floor={place.up ? undefined : ''}>
		<a class="brand" href={resolve('/')} aria-label="simcluster, the floor">
			<!-- The mark waits while anything on the page is waited for, or the next page is. -->
			<Logo waiting={busy.any || navigating.to !== null} />
			<span class="display">simcluster</span>
		</a>

		<nav class="way" aria-label="Where you are">
			{#if place.up}
				<a class="up" href={resolve(place.up.href)}>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d="M13 8H4m3.5-3.5L4 8l3.5 3.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/>
					</svg>
					<span class="up-name"><span class="sr-only">Up to </span>{place.up.label}</span>
				</a>
			{/if}
			<button
				class="place"
				type="button"
				popovertarget="site-go"
				bind:this={placeButton}
				style:--room={place.sub ? subColor(place.sub) : place.room?.color}
			>
				{#if place.room}
					<i class="swatch" aria-hidden="true"></i>
				{/if}
				<span class="place-name"><span class="sr-only">You are in </span>{place.name}</span>
				<span class="sr-only">. Go somewhere else</span>
				<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
		</nav>

		<div class="tools">
			{#if account.status === 'in'}
				<button
					class="btn compose"
					data-size="small"
					type="button"
					aria-haspopup="dialog"
					onclick={() => composer.show()}
				>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d="M10.5 2.5 13.5 5.5 6 13H3v-3zM9 4l3 3"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linejoin="round"
						/>
					</svg>
					<span class="compose-name">Post<span class="sr-only"> to Bluesky</span></span>
				</button>
			{/if}
			<button
				class="btn theme"
				data-size="small"
				data-kind="quiet"
				type="button"
				popovertarget="site-look"
				title="Appearance"
				aria-label="Appearance: {paletteName}, {themeName.toLowerCase()}"
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
				</svg>
			</button>
			<button
				class="btn who"
				data-size="small"
				data-out={account.status === 'out' || undefined}
				type="button"
				popovertarget="site-who"
				onclick={toForm}
			>
				{#if account.status === 'in'}
					<Disc author={{ id: account.did ?? '', name: account.name }} size={24} />
					<span class="who-name">{account.name}</span>
				{:else if account.status === 'starting'}
					<!--
					  This lasts past the first moment only when the browser kept a
					  sign-in, so what is on its way is most likely a face and a name.
					-->
					<i class="bone disc" data-shape="disc" aria-hidden="true"></i>
					<span class="who-name">
						<i class="bone" style:--bone-w="5.5em" aria-hidden="true"></i>
					</span>
					<span class="sr-only">Checking whether you are signed in</span>
				{:else}
					Sign in
				{/if}
			</button>
		</div>
	</header>
</div>

<div id="site-go" class="pop go" popover bind:this={go} onbeforetoggle={anchor}>
	<nav aria-label="Go to">
		<ul>
			<li>
				<a
					class="dest"
					href={resolve('/')}
					aria-current={place.up ? undefined : 'page'}
					onclick={shut}
				>
					<span class="dest-mark"></span>
					<span class="dest-name">{FLOOR_NAME}</span>
					{#if people.length}
						<span class="dest-note mono">{count(people.length, 'person', 'people')} around</span>
					{/if}
				</a>
			</li>
		</ul>
		<h3>Rooms</h3>
		<ul>
			{#each ROOMS as room (room.id)}
				{const inside = $derived(people.filter((p) => p.place === room.id).length)}
				<li>
					<a
						class="dest"
						href={resolve(room.path)}
						aria-current={place.room?.id === room.id ? 'page' : undefined}
						style:--room={room.color}
						onclick={shut}
					>
						<span class="dest-mark"><i class="swatch" aria-hidden="true"></i></span>
						<span class="dest-name">{room.name}</span>
						{#if locked(room)}
							<span class="dest-note" title="Members only"><Lock size={12} /></span>
							<span class="sr-only">(members only)</span>
						{:else if inside}
							<span class="dest-note mono">{inside} {room.doing}</span>
						{/if}
					</a>
					{#if subroomsOf(room.id).length}
						<ul class="inner" aria-label="Inside {room.name}">
							{#each subroomsOf(room.id) as sub (sub.id)}
								<li>
									<a
										class="dest"
										href={resolve(sub.path)}
										aria-current={place.sub?.id === sub.id ? 'page' : undefined}
										style:--room={subColor(sub)}
										onclick={shut}
									>
										<span class="dest-mark"><i class="swatch" aria-hidden="true"></i></span>
										<span class="dest-name">{sub.name}</span>
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
		<h3>The simcluster</h3>
		<ul>
			{#each PAGES as p (p.path)}
				<li>
					<a
						class="dest"
						href={resolve(p.path)}
						aria-current={page.url.pathname.startsWith(p.path) ? 'page' : undefined}
						onclick={shut}
					>
						<span class="dest-mark"></span>
						<span class="dest-name">{p.name}</span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</div>

<div
	id="site-who"
	class="pop"
	data-form={account.status === 'in' ? undefined : ''}
	popover
	bind:this={who}
>
	{#if account.status === 'in'}
		<div>
			<p class="pop-title">{account.name}</p>
			{#if account.handle && account.handle !== account.name}
				<p class="small muted mono">@{account.handle}</p>
			{/if}
		</div>
		{#if now.kind === 'member'}
			<p class="small">{memberLine}</p>
		{:else if now.kind === 'outsider'}
			<p class="small">
				You’re not a member of {group.face?.displayName ?? 'the group'} yet, so the members’ rooms are
				shut to you.
				{group.invites.length ? 'You have an invitation waiting.' : ''}
			</p>
		{:else if now.kind === 'unknown'}
			<p class="small">{now.error}</p>
		{:else if now.kind === 'checking'}
			<p class="small muted">{now.text}</p>
		{/if}
		{#if account.stale}
			<p class="small">
				This site now asks for more than your sign-in allows. Sign in again to grant it.
			</p>
		{/if}
		<div class="row">
			<a class="btn" data-size="small" href={resolve('/group')} onclick={shut}>The group</a>
			{#if account.stale}
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={account.busy}
					onclick={() => account.signIn(account.handle ?? account.did ?? '')}
				>
					Sign in again
				</button>
			{/if}
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signOut()}
			>
				Sign out
			</button>
		</div>
	{:else}
		<SignIn framed={false} />
	{/if}
	<!-- On a phone the dock has no room for a button of its own for this. -->
	<details class="look-fold">
		<summary>
			<span>Appearance</span>
			<span class="mono muted">{paletteName} · {themeName.toLowerCase()}</span>
		</summary>
		<div class="look-body">{@render appearance()}</div>
	</details>
</div>

<!-- Loaded the first time someone opens it. -->
{#if composer.wanted}
	{#await import('#lib/bluesky/Composer.svelte') then loaded}
		<loaded.default />
	{/await}
{/if}

<div id="site-look" class="pop" popover bind:this={look}>
	<p class="pop-title">Appearance</p>
	{@render appearance()}
</div>

<style>
	/* For the keyboard: past the bar, to the page. */
	.skip {
		position: fixed;
		top: 8px;
		left: 8px;
		z-index: 40;
		padding: 8px 12px;
		font-weight: 600;
		color: var(--text-on-accent);
		background: var(--fill-primary);
		border-radius: var(--radius-control);
		transform: translateY(-200%);
	}

	.skip:focus {
		transform: none;
	}

	/* In a wide window the dock is only the bar: the wrapper makes no box. */
	.dock {
		display: contents;
	}

	.site {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 20px;
		height: var(--bar-h);
		padding: 0 var(--page-edge);
		background: var(--bg-primary);
		border-bottom: var(--edge) solid var(--border-medium);
	}

	.fade {
		display: none;
	}

	.brand {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 10px;
		font-size: 1.12rem;
		color: var(--text-primary);
		text-decoration: none;
	}

	/* ─── Up, and where you are: two halves of one control ─── */

	.way {
		display: flex;
		min-width: 0;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.up,
	.place {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		height: 34px;
		padding: 0 12px;
		font-size: 0.9rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		color: var(--text-primary);
		text-decoration: none;
		background: none;
		border: 0;
		border-radius: calc(var(--radius-control) - 1px);
		cursor: pointer;
		transition: background var(--motion-quick) var(--ease-soft);
	}

	.up {
		flex: none;
		padding-left: 9px;
		color: var(--text-secondary);
		border-right: 1px solid var(--border-medium);
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}

	.up svg {
		flex: none;
	}

	@media (hover: hover) {
		.up:hover,
		.place:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.up-name,
	.place-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chevron {
		flex: none;
		margin-left: -2px;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.dock:has(~ #site-go:popover-open) .chevron {
		rotate: 180deg;
	}

	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.tools {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	.theme {
		width: 36px;
		padding: 0;
	}

	.compose {
		gap: 6px;
	}

	.who {
		gap: 8px;
		max-width: 16em;
	}

	.who:has(:global(.disc)) {
		padding-left: 4px;
	}

	.who-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Whoever it turns out to be comes in where the bones stood. */
	.who > :global(.disc),
	.who-name {
		animation: arrive var(--motion-panel) var(--ease-soft);
	}

	.who .bone.disc {
		--bone-s: 24px;
	}

	@keyframes arrive {
		from {
			opacity: 0;
		}
	}

	/* ─── What the bar opens ─── */

	.pop {
		position: fixed;
		inset: calc(var(--bar-h) + 4px) var(--page-edge) auto auto;
		width: min(380px, calc(100vw - 2 * var(--page-edge)));
		/* The handle suggestions hang below the box. */
		overflow: visible;
		margin: 0;
		padding: 16px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		opacity: 0;
		translate: 0 -6px;
		transition:
			opacity var(--motion-quick) var(--ease-soft),
			translate var(--motion-quick) var(--ease-soft),
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
	}

	.pop:popover-open {
		display: grid;
		gap: 12px;
		opacity: 1;
		translate: 0 0;
	}

	@starting-style {
		.pop:popover-open {
			opacity: 0;
			translate: 0 -6px;
		}
	}

	.pop-title {
		font-size: 1.06rem;
		font-weight: 700;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	/* The list of places, under the button that names this one. */
	.go {
		inset: calc(var(--bar-h) + 4px) auto auto var(--x, var(--page-edge));
		width: min(300px, calc(100vw - 2 * var(--page-edge)));
		max-height: calc(100dvh - var(--bar-h) - 16px);
		padding: 8px;
		overflow-y: auto;
	}

	.go nav {
		display: grid;
		gap: 2px;
	}

	.go h3 {
		margin: 10px 8px 4px;
	}

	.go ul {
		display: grid;
		gap: 1px;
	}

	.dest {
		display: grid;
		grid-template-columns: 26px minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 0 10px 0 8px;
		font-weight: 600;
		color: var(--text-primary);
		text-decoration: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	.dest:hover {
		background: var(--bg-secondary);
	}

	.dest[aria-current='page'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.dest-mark {
		display: grid;
		justify-items: center;
	}

	/* The rooms inside a room hang under it, on a rule that ties them to it. */
	.inner {
		margin: 2px 0 4px 20px;
		padding-left: 6px;
		border-left: 1.5px solid var(--border-medium);
	}

	.inner .dest {
		min-height: 34px;
		font-weight: 550;
	}

	.inner .swatch {
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}

	.dest-note {
		display: inline-flex;
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* ─── Appearance ─── */

	.look-fold {
		display: none;
	}

	.shades {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
	}

	.palettes {
		display: grid;
		gap: 2px;
		margin: 0 -8px;
	}

	.palette {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0 12px;
		align-items: center;
		width: 100%;
		padding: 7px 8px;
		text-align: left;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.palette:hover {
		background: var(--bg-secondary);
	}

	.palette[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.chips {
		grid-row: span 2;
		display: flex;
		gap: 3px;
		padding: 5px;
		background: var(--bg-primary);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
	}

	.chips i {
		width: 12px;
		height: 22px;
		border-radius: 1px;
	}

	.palette-name {
		font-weight: 600;
		line-height: 1.25;
	}

	.palette-about {
		font-size: 0.82rem;
		line-height: 1.25;
		color: var(--text-tertiary);
	}

	/*
	 * ─── A phone ───
	 * The bar is a dock that floats over the foot of the page, and what it
	 * opens comes up from it as a sheet. Left to right: the way up (on the
	 * floor, the site's name, since there is nowhere further up), where you
	 * are, and you.
	 */
	@media (max-width: 760px) {
		.dock {
			position: fixed;
			inset: auto var(--dock-gap) var(--dock-bottom) var(--dock-gap);
			z-index: 30;
			display: block;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-strong);
			border-radius: var(--radius-dock);
			box-shadow: var(--shadow-pop);
		}

		/* The page's tools, when it has put some here: one row, over a hairline. */
		.dock-strip {
			display: flex;
			align-items: center;
			gap: 6px;
			height: var(--dock-tools);
			padding: 0 6px;
			border-bottom: 1px solid var(--border-medium);
		}

		/* In a room, what is switched on is in the room's colour, as on its page. */
		.dock-strip[data-room] {
			--accent-soft: color-mix(in srgb, var(--room) 16%, var(--bg-elevated));
			--accent-soft-fg: var(--text-primary);
			--accent-soft-border: color-mix(in srgb, var(--room) 60%, var(--bg-elevated));
		}

		.site {
			position: static;
			gap: 4px;
			height: calc(var(--dock-h) - 2 * var(--edge));
			padding: 0 6px;
			background: none;
			border: 0;
		}

		.fade {
			position: fixed;
			inset: auto 0 0;
			z-index: 29;
			display: block;
			height: calc(var(--dock-space) + 8px);
			background: linear-gradient(
				to top,
				var(--bg-primary) calc(var(--dock-space) - var(--dock-gap) - var(--dock-h) / 2),
				transparent
			);
			pointer-events: none;
		}

		.brand {
			--logo-size: 26px;
			gap: 8px;
			padding: 0 6px 0 4px;
			font-size: 1.02rem;
		}

		.site:not([data-floor]) .brand {
			display: none;
		}

		/* Signed out, the sheet over the dock already says the name, and the button that signs in needs the width. */
		.site:has(.who[data-out]) .brand .display {
			display: none;
		}

		.way {
			flex: 1;
			background: none;
			border: 0;
		}

		.up,
		.place {
			height: 44px;
			padding: 0 10px;
			font-size: 0.94rem;
			border-radius: var(--radius-control);
		}

		/* On a narrow phone the two names give way together, a little each. */
		.up {
			flex: 0 1 auto;
			padding-left: 8px;
			border-right: 0;
		}

		.place {
			flex: 0 1 auto;
		}

		/* A hairline between the two, standing clear of the dock's edges. */
		.up + .place {
			position: relative;
			margin-left: 9px;
		}

		.up + .place::before {
			content: '';
			position: absolute;
			left: -5px;
			top: 10px;
			bottom: 10px;
			border-left: 1px solid var(--border-medium);
		}

		/* The list comes up from the dock, so the arrow points up. */
		.chevron {
			rotate: 180deg;
		}

		.dock:has(~ #site-go:popover-open) .chevron {
			rotate: 0deg;
		}

		.theme {
			display: none;
		}

		.compose {
			width: 44px;
			min-height: 44px;
			padding: 0;
			background: none;
			border-color: transparent;
		}

		/* A narrow phone has no room for the name beside the button that writes a post. */
		@media (max-width: 400px) {
			.site:has(.compose) .brand .display {
				display: none;
			}
		}

		.compose-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.who {
			min-height: 44px;
		}

		.who:has(:global(.disc)) {
			width: 44px;
			padding: 0;
			background: none;
			border-color: transparent;
		}

		.who :global(.disc) {
			--s: 32px !important;
		}

		.who .bone.disc {
			--bone-s: 32px;
		}

		.who-name {
			display: none;
		}

		/* Signed out, signing in is the one thing to do here. */
		.who[data-out] {
			padding: 0 14px;
			color: var(--text-on-accent);
			background: var(--fill-primary);
			border-color: var(--fill-primary);
		}

		.pop,
		.go {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			overflow-y: auto;
			overscroll-behavior: contain;
			border-radius: var(--radius-dock);
			translate: 0 12px;
		}

		@starting-style {
			.pop:popover-open {
				translate: 0 12px;
			}
		}

		.pop::backdrop {
			background: var(--veil);
		}

		/* A sheet with a field in it sits at the top, where the keyboard will not cover it. */
		.pop[data-form] {
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			max-height: none;
			overflow: visible;
			translate: 0 -12px;
		}

		.pop[data-form]:popover-open {
			translate: 0 0;
		}

		@starting-style {
			.pop[data-form]:popover-open {
				translate: 0 -12px;
			}
		}

		.go {
			padding: 8px;
		}

		.dest {
			min-height: 48px;
			font-size: 1.02rem;
		}

		.inner .dest {
			min-height: 44px;
		}

		.look-fold {
			display: block;
			padding-top: 12px;
			border-top: 1px solid var(--border-subtle);
		}

		.look-fold summary {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
			min-height: 44px;
			font-weight: 600;
			cursor: pointer;
			list-style: none;
		}

		.look-fold summary::-webkit-details-marker {
			display: none;
		}

		.look-fold summary .mono {
			font-size: calc(0.84rem * var(--mono-scale));
			font-weight: 500;
		}

		.look-body {
			display: grid;
			gap: 12px;
			padding-top: 8px;
		}

		.palette {
			min-height: 48px;
		}
	}
</style>
