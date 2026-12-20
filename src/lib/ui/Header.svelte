<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access, locked } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { ROOMS, roomForPath } from '#lib/rooms.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import Lock from './Lock.svelte';
	import Logo from './Logo.svelte';
	import SignIn from './SignIn.svelte';

	const here = $derived(roomForPath(page.url.pathname));
	const onAbout = $derived(page.url.pathname.startsWith('/about'));
	const onGroup = $derived(page.url.pathname.startsWith('/group'));
	const now = $derived(access());
	const memberLine = $derived.by(() => {
		const roles = group.standing?.roles.filter((role) => role !== 'member') ?? [];
		const name = group.face?.displayName ?? 'the group';
		return `You are a member of ${name}${roles.length ? ` (${roles.join(', ')})` : ''}.`;
	});

	const paletteName = $derived(PALETTES.find((p) => p.id === theme.palette)?.name ?? '');
	const themeName = $derived(THEMES.find((t) => t.id === theme.choice)?.name ?? '');

	let who = $state<HTMLElement>();
</script>

<header class="site">
	<a class="brand" href={resolve('/')} aria-label="simcluster, the floor">
		<Logo />
		<span class="display">simcluster</span>
	</a>

	<nav aria-label="Rooms">
		<ul>
			{#each ROOMS as room (room.id)}
				<li>
					<a
						class="mono"
						href={resolve(room.path)}
						aria-current={here?.id === room.id ? 'page' : undefined}
						style:--room={room.color}
					>
						<i aria-hidden="true"></i>{room.name}
						{#if locked(room)}
							<span class="shut" title="Members only"><Lock size={11} /></span>
							<span class="sr-only">(members only)</span>
						{/if}
					</a>
				</li>
			{/each}
			<li>
				<a class="mono plain" href={resolve('/group')} aria-current={onGroup ? 'page' : undefined}>
					Group
				</a>
			</li>
			<li>
				<a class="mono plain" href={resolve('/about')} aria-current={onAbout ? 'page' : undefined}>
					About
				</a>
			</li>
		</ul>
	</nav>

	<div class="tools">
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
		<button class="btn who" data-size="small" popovertarget="site-who">
			{#if account.status === 'in'}
				{account.name}
			{:else if account.status === 'starting'}
				<span class="muted">…</span><span class="sr-only">Checking whether you are signed in</span>
			{:else}
				Sign in
			{/if}
		</button>
	</div>
</header>

<div id="site-who" class="pop" popover bind:this={who}>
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
			<a class="btn" data-size="small" href={resolve('/group')} onclick={() => who?.hidePopover()}>
				The group
			</a>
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
</div>

<div id="site-look" class="pop" popover>
	<p class="pop-title">Appearance</p>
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
</div>

<style>
	.site {
		position: sticky;
		top: 0;
		z-index: 20;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0 24px;
		height: var(--header-h);
		padding: 0 var(--page-edge);
		background: var(--bg-primary);
		border-bottom: var(--edge) solid var(--border-medium);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		font-size: 1.12rem;
		color: var(--text-primary);
		text-decoration: none;
	}

	/* On a phone the name shares its row with the buttons, so the mark gives a little back. */
	@media (max-width: 760px) {
		.brand {
			--logo-size: 24px;
		}
	}

	nav {
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	nav ul {
		display: flex;
		gap: 4px;
	}

	nav a {
		/* Holds its hidden "(members only)", which would otherwise widen the page from the scrolled row. */
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 10px;
		font-size: calc(0.92rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-secondary);
		text-decoration: none;
		white-space: nowrap;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
	}

	nav a:hover {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	nav a[aria-current='page'] {
		color: var(--text-primary);
		background: var(--bg-elevated);
		border-color: var(--border-medium);
	}

	nav .shut {
		display: inline-flex;
		margin-left: -2px;
		color: var(--text-faint);
	}

	nav i {
		width: 10px;
		height: 10px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}

	.tools {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.who {
		max-width: 16em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.pop {
		position: fixed;
		inset: 60px var(--page-edge) auto auto;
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
	}

	.pop:popover-open {
		display: grid;
		gap: 12px;
	}

	.pop-title {
		font-size: 1.06rem;
		font-weight: 700;
	}

	.theme {
		width: 36px;
		padding: 0;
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

	/* About is a page, not a room: no colour square, and a little apart. */
	nav a.plain {
		margin-left: 8px;
		--room: var(--text-primary);
	}

	/* On a phone the rooms get a row of their own under the name. */
	@media (max-width: 760px) {
		.site {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-rows: 52px 44px;
			align-content: start;
		}

		nav {
			grid-column: 1 / -1;
			grid-row: 2;
			margin: 0 calc(-1 * var(--page-edge));
			padding: 0 var(--page-edge);
			border-top: 1px solid var(--border-subtle);
		}

		nav a {
			height: 43px;
			border-radius: 0;
			border-width: 0 0 2px;
		}

		nav a[aria-current='page'] {
			background: none;
			border-color: var(--room);
		}
	}
</style>
