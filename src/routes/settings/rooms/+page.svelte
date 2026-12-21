<script lang="ts">
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { watching } from '#lib/news/watch.svelte.ts';
	import { NEW_IN, NEWS_MODES } from '#lib/news/watch.ts';
	import { NEWSY } from '#lib/news/news.ts';
	import { ROOMS } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import { thumb } from '#lib/ui/motion.ts';

	/**
	 * How each room tells a member there is something new in it
	 * (src/lib/news/watch.ts): whether Home points the way to rooms that
	 * are off the screen at all, and for each room that can have something
	 * new, whether it is watched (its count, and the pull at Home's edge),
	 * counted only (its count, without the pull) or muted (nothing).
	 *
	 * The chips at Home's edge are called pointers here, since each points
	 * the way to its room; in the code they are pulls (src/lib/floor/Pulls.svelte).
	 *
	 * Kept with the rest of the settings, in the member's account once they
	 * are signed in (src/lib/settings), so every device they sign in on
	 * agrees. Only a member has anything new to be told about, so anyone else
	 * is told what this will be for.
	 */

	const now = $derived(access());
	const member = $derived(now.kind === 'member');

	/** The rooms that can have something new, in the order the site lists them. */
	const rooms = ROOMS.filter((room) => NEWSY.includes(room.id));
</script>

<svelte:head>
	<title>Rooms settings · {SITE_NAME}</title>
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Settings</p>
		<h1 class="display">Rooms</h1>
		<p class="lede">
			What each room tells you when something new comes into it. Watch a room and Home points the
			way to it; mute one and it says nothing at all.
		</p>
		{#if member}
			<p class="small muted">
				{#if settings.inAccount}
					Kept in your account with your other settings, so every device you sign in on agrees.
				{:else}
					Kept in this browser for now.
				{/if}
			</p>
		{/if}
	</section>

	{#if member}
		<section class="card" aria-labelledby="pointers-title">
			<h2 id="pointers-title">Pointers on Home</h2>
			<div class="switch two" role="group" aria-label="Pointers on Home" {@attach thumb}>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={watching.pulls}
					onclick={() => watching.setPulls(true)}
				>
					On
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={!watching.pulls}
					onclick={() => watching.setPulls(false)}
				>
					Off
				</button>
			</div>
			<p>
				{#if watching.pulls}
					When a room you watch has something new and its tile is off the screen, a pointer at the
					edge of Home names it and says how many, with an arrow showing the way. Press it and the
					room comes into view.
				{:else}
					No pointers at the edge of Home. The rooms still say how many new things they hold on
					their tiles, in their cards and on the map of the rooms, unless you’ve muted them.
				{/if}
			</p>
		</section>

		<section class="card" aria-labelledby="each-title">
			<div class="head">
				<h2 id="each-title">Each room</h2>
				<p class="small muted">Every room is watched until you choose otherwise.</p>
			</div>
			<dl class="key">
				{#each NEWS_MODES as mode (mode.id)}
					<div>
						<dt>{mode.name}</dt>
						<dd>
							{#if mode.id === 'watch'}
								It says how many new things it holds, and Home points the way to it while it’s off
								the screen.
							{:else if mode.id === 'count'}
								It says how many, and Home doesn’t point the way.
							{:else}
								It says nothing is new. Unmute it and it counts from when you last looked in it.
							{/if}
						</dd>
					</div>
				{/each}
			</dl>
			{#if !watching.pulls}
				<p class="small muted">
					The pointers are off, so Watch and Count only come to the same for now.
				</p>
			{/if}
			<ul class="rooms">
				{#each rooms as room (room.id)}
					{const mode = $derived(watching.modeOf(room.id))}
					<li class="room" style:--room={room.color} data-muted={mode === 'mute' || undefined}>
						<div class="what">
							<span class="name">
								<i class="swatch" aria-hidden="true"></i>
								{room.name}
							</span>
							<span class="small muted">{NEW_IN[room.id]}</span>
						</div>
						<div class="switch three" role="group" aria-label={room.name} {@attach thumb}>
							{#each NEWS_MODES as choice (choice.id)}
								<button
									class="btn"
									data-size="small"
									type="button"
									aria-pressed={mode === choice.id}
									onclick={() => watching.setMode(room.id, choice.id)}
								>
									{choice.name}
								</button>
							{/each}
						</div>
					</li>
				{/each}
			</ul>
			<p class="small muted">
				The Feed, the listening room, the Map, the Directory, the Forge and Landmarks never say
				anything is new: what they show is read only on their own pages.
			</p>
		</section>

		<section class="card" aria-labelledby="reset-title">
			<h2 id="reset-title">Start again</h2>
			<p>Every room watched, with the pointers on.</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={!watching.changed}
					onclick={() => watching.reset()}
				>
					Reset all
				</button>
				<a class="btn" data-size="small" data-kind="quiet" href={resolve('/settings')}>
					Back to Settings
				</a>
			</div>
		</section>
	{:else}
		<section class="card" aria-labelledby="later-title">
			<h2 id="later-title">Once you’re a member</h2>
			<p>
				Each room says how many new things it holds since you last looked in it, and Home points the
				way to a room with something new that’s off the screen. This is where you’ll choose which
				rooms do that, which only count, and which say nothing.
			</p>
			<div class="row">
				<a class="btn" data-size="small" data-kind="quiet" href={resolve('/settings')}>
					Back to Settings
				</a>
			</div>
		</section>
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: 20px;
		width: min(760px, calc(100% - 2 * var(--page-edge)));
		margin: 0 auto;
		padding: calc(40px + var(--inset-top)) 0 calc(64px + var(--dock-space));
	}

	.intro {
		display: grid;
		gap: 6px;
	}

	.kicker {
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-tertiary);
	}

	h1 {
		font-size: 2.4rem;
	}

	.lede {
		font-size: 1.1rem;
	}

	.card {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	h2 {
		font-size: 1.15rem;
	}

	.head {
		display: grid;
		gap: 2px;
	}

	.switch {
		display: grid;
		gap: 4px;
	}

	.two {
		grid-template-columns: repeat(2, 1fr);
		max-width: 240px;
	}

	.three {
		grid-template-columns: repeat(3, 1fr);
		flex: 0 0 auto;
		width: min(100%, 320px);
	}

	.key {
		display: grid;
		gap: 4px;
	}

	.key > div {
		display: grid;
		grid-template-columns: 7.5em 1fr;
		gap: 8px;
	}

	.key dt {
		font-weight: 700;
	}

	/* On a phone each word goes over what it means, so neither is squeezed. */
	@media (max-width: 520px) {
		.key {
			gap: 8px;
		}

		.key > div {
			grid-template-columns: 1fr;
			gap: 0;
		}
	}

	.rooms {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.room {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		padding: 12px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.what {
		display: grid;
		flex: 1 1 200px;
		gap: 2px;
		min-width: 0;
	}

	.name {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-weight: 700;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: 2px;
	}

	.room[data-muted] .name {
		opacity: 0.55;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
