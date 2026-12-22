<script lang="ts">
	import { away } from '#lib/away/away.svelte.ts';
	import { AWAY_AFTERS, AWAY_WAYS } from '#lib/away/choice.ts';
	import { watching } from '#lib/news/watch.svelte.ts';
	import { NEW_IN, NEWS_MODES, type NewsMode } from '#lib/news/watch.ts';
	import { NEWSY } from '#lib/news/news.ts';
	import { ROOMS } from '#lib/rooms.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Members from '#lib/settings/Members.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import { isOut } from '#lib/tour/steps.ts';
	import TourBar from '#lib/tour/TourBar.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import Switch from '#lib/ui/Switch.svelte';

	/**
	 * Rooms, an area of Settings (src/lib/settings/areas.ts): how each room
	 * tells a member there is something new in it, what they are told when
	 * they come back after a while away, and the tour round the rooms.
	 *
	 * What is new (src/lib/news/watch.ts): whether Home points the way to
	 * rooms that are off the screen at all, and for each room that can have
	 * something new, whether it is watched (its count, and the pull at Home's
	 * edge), counted only (its count, without the pull) or muted (nothing).
	 * The chips at Home's edge are called pointers here, since each points
	 * the way to its room; in the code they are pulls
	 * (src/lib/floor/Pulls.svelte).
	 *
	 * Coming back (src/lib/away): whether what happened while they were away
	 * is offered as a card, as a notification or not at all, and after how
	 * long away.
	 *
	 * The tour (src/lib/tour): whether it is out, and how far round it they
	 * are.
	 *
	 * All of it is kept with the rest of the settings, in the member's
	 * account once they are signed in (src/lib/settings), so every device
	 * they sign in on agrees. Only a member has anything new to be told
	 * about, so anyone else is told what this is for.
	 */

	const ON_OFF = [
		{ id: 'on', name: 'On' },
		{ id: 'off', name: 'Off' }
	] as const;

	const TOUR = [
		{ id: 'out', name: 'Out' },
		{ id: 'away', name: 'Put away' }
	] as const;

	/** What each choice does, beside its name. */
	const MODE_DOES: Record<NewsMode, string> = {
		watch: 'Counts what’s new, and Home points the way.',
		count: 'Counts what’s new, without a pointer.',
		mute: 'Says nothing. Unmuted, it counts from when you last looked.'
	};

	/** The rooms that can have something new, in the order the site lists them, and the names of those that can't. */
	const rooms = ROOMS.filter((room) => NEWSY.includes(room.id));
	const quiet = new Intl.ListFormat('en', { type: 'conjunction' }).format(
		ROOMS.filter((room) => !NEWSY.includes(room.id)).map((room) => room.name)
	);

	/** Whether the tour is out, and how far round it they are. */
	const tourOut = $derived(isOut(tour.record));
	const tourAt = $derived(guide.progress);
</script>

<AreaHead id="rooms" />

<Members
	about="Each room tells a member how many new things it holds since they last looked, and Home points the way to it. Members choose which rooms do that, how they hear what happened while they were away, and whether the tour is out."
>
	<Setting name="Pointers on Home">
		{#snippet control(by)}
			<Switch
				options={ON_OFF}
				value={watching.pulls ? 'on' : 'off'}
				pick={(id) => watching.setPulls(id === 'on')}
				labelledby={by}
			/>
		{/snippet}
		<p>
			{#if watching.pulls}
				When a room you watch has something new and its tile is off the screen, a pointer at Home’s
				edge names it and shows the way.
			{:else}
				No pointers at Home’s edge. Rooms still count what’s new on their tiles, unless you’ve muted
				them.
			{/if}
		</p>
	</Setting>

	<Setting name="Each room">
		<dl class="key">
			{#each NEWS_MODES as mode (mode.id)}
				<div>
					<dt>{mode.name}</dt>
					<dd>{MODE_DOES[mode.id]}</dd>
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
					<div class="modes">
						<Switch
							options={NEWS_MODES}
							value={mode}
							pick={(id) => watching.setMode(room.id, id)}
							label={room.name}
							wide
						/>
					</div>
				</li>
			{/each}
		</ul>
		<p class="small muted">{quiet} never say anything is new.</p>
		<div class="reset">
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={!watching.changed}
				onclick={() => watching.reset()}
			>
				Reset all
			</button>
			<span class="small muted">Every room watched, with the pointers on.</span>
		</div>
	</Setting>

	<Setting name="When you come back" id="away">
		{#snippet control(by)}
			<Switch
				options={AWAY_WAYS}
				value={away.way}
				pick={(id) => settings.set({ awaySummary: id })}
				labelledby={by}
			/>
		{/snippet}
		<p>
			Back after a while away, the site tells you what happened in the rooms while you were gone:
			where things were added, when, who took part, and what’s for you.
		</p>
		{#if away.way !== 'off'}
			<div class="after">
				<span class="small muted" id="away-after">Once I’ve been away for</span>
				<Switch
					options={AWAY_AFTERS}
					value={away.after}
					pick={(id) => settings.set({ awayAfter: id })}
					labelledby="away-after"
				/>
			</div>
			<p class="small muted">
				{away.way === 'card'
					? 'A card comes up at the top of the window.'
					: 'It comes as one of your notifications, and the bell counts it.'}
				Either way it stays in the overview for 12 hours after you come back. Away counts from when you
				were last on the site in this browser, or looked in a room on any device, whichever was later.
			</p>
		{:else}
			<p class="small muted">
				Nothing is shown when you come back, in the overview either. This browser still notes when
				you were last here, and keeps that to itself, so turning it back on works straight away.
			</p>
		{/if}
	</Setting>

	<Setting name="Tour">
		{#snippet control(by)}
			<Switch
				options={TOUR}
				value={tourOut ? 'out' : 'away'}
				pick={(id) => (id === 'out' ? tour.bringBack() : tour.putAway())}
				labelledby={by}
			/>
		{/snippet}
		<p>
			A way round the site: a room to go into next and a few things to try, ticked off as you go.
		</p>
		<div class="tour-progress">
			<TourBar rooms={tourAt.rooms} />
			<p class="small mono">
				{tourAt.seen} of {tourAt.rooms.length} rooms, {tourAt.done} of {tourAt.tasks.length} things tried
			</p>
		</div>
	</Setting>
</Members>

<style>
	.key {
		display: grid;
		gap: 4px;
		font-size: 0.92rem;
	}

	.key > div {
		display: grid;
		grid-template-columns: 6em 1fr;
		gap: 8px;
	}

	.key dt {
		font-weight: 700;
	}

	.key dd {
		color: var(--text-secondary);
	}

	/* A second choice under the first, with its question beside it. */
	.after {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 12px;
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
		padding: 10px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.room:last-child {
		border-bottom: 1px solid var(--border-subtle);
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

	.modes {
		flex: 0 0 auto;
		width: min(100%, 300px);
	}

	.reset {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
	}

	.tour-progress {
		display: grid;
		gap: 6px;
		max-width: 380px;
	}

	.tour-progress p {
		color: var(--text-secondary);
	}

	@media (prefers-reduced-motion: reduce) {
		.name {
			transition: none;
		}
	}
</style>
