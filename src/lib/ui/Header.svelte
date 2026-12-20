<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { ROOMS, roomForPath } from '#lib/rooms.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import NameForm from './NameForm.svelte';

	const here = $derived(roomForPath(page.url.pathname));
	const onAbout = $derived(page.url.pathname.startsWith('/about'));

	const paletteName = $derived(PALETTES.find((p) => p.id === theme.palette)?.name ?? '');
	const themeName = $derived(THEMES.find((t) => t.id === theme.choice)?.name ?? '');

	let who = $state<HTMLElement>();
	let about = $state<HTMLElement>();
	// Clearing asks twice: the second press is the one that does it.
	let sure = $state(false);

	function clear() {
		if (!sure) {
			sure = true;
			return;
		}
		store.reset();
		sure = false;
		about?.hidePopover();
	}
</script>

<header class="site">
	<a class="brand" href={resolve('/')} aria-label="simcluster, the floor">
		<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
			<rect
				x="1.5"
				y="1.5"
				width="21"
				height="21"
				rx="2"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
			/>
			<circle cx="8" cy="9" r="2.6" fill="var(--room-chat)" />
			<circle cx="16" cy="8" r="2" fill="var(--room-forum)" />
			<circle cx="13" cy="16" r="3" fill="var(--room-arcade)" />
		</svg>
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
					</a>
				</li>
			{/each}
			<li>
				<a class="mono plain" href={resolve('/about')} aria-current={onAbout ? 'page' : undefined}>
					About
				</a>
			</li>
		</ul>
	</nav>

	<div class="tools">
		<button
			class="btn"
			data-size="small"
			data-kind="quiet"
			popovertarget="site-about"
			aria-label="Early build"
		>
			<span class="live" aria-hidden="true"></span>
			<span aria-hidden="true">Early<span class="roomy">&nbsp;build</span></span>
		</button>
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
		<button class="btn" data-size="small" popovertarget="site-who">
			{store.me ? store.me.name : 'Pick a name'}
		</button>
	</div>
</header>

<div id="site-who" class="pop" popover bind:this={who}>
	{#if store.me}
		<p class="pop-title">You are {store.me.name}</p>
	{:else}
		<p class="pop-title">Join in</p>
	{/if}
	<NameForm
		label={store.me ? 'Change your name' : 'What should we call you?'}
		action={store.me ? 'Save' : 'Join in'}
		ondone={() => who?.hidePopover()}
	/>
	<p class="small muted">
		A name is all there is for now. Signing in with your own handle comes with the shared version of
		the site.
	</p>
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

<div id="site-about" class="pop" popover bind:this={about} ontoggle={() => (sure = false)}>
	<p class="pop-title">This is an early build</p>
	<p class="small">
		Everything you write here (messages, threads, votes, scores) is saved in this browser only.
		Nobody else can see it yet, and you will not see theirs.
	</p>
	<label class="check">
		<input
			type="checkbox"
			checked={presence.samples}
			onchange={(event) => presence.setSamples(event.currentTarget.checked)}
		/>
		<span>
			<strong>Show sample members</strong>
			<span class="small muted">
				Six invented members who wander the rooms, so you can see how presence looks. They are
				marked as samples and never write anything.
			</span>
		</span>
	</label>
	<button class="btn" data-size="small" onclick={clear}>
		{sure ? 'Press again to clear it all' : 'Clear what I wrote here'}
	</button>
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

	.brand svg {
		flex: none;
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

	.live {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.pop {
		position: fixed;
		inset: 60px var(--page-edge) auto auto;
		width: min(360px, calc(100vw - 2 * var(--page-edge)));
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

	.check {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 10px;
		align-items: start;
		cursor: pointer;
	}

	.check input {
		width: 18px;
		height: 18px;
		margin: 3px 0 0;
		accent-color: var(--fill-primary);
	}

	.check span span {
		display: block;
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

		.roomy {
			display: none;
		}
	}
</style>
