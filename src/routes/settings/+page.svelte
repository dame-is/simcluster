<script lang="ts">
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { AWAY_AFTERS, AWAY_WAYS } from '#lib/away/choice.ts';
	import { away } from '#lib/away/away.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import { isClient } from '#lib/clients/clients.ts';
	import { declaration } from '#lib/clients/declaration.svelte.ts';
	import { declares, describeEntry, splits } from '#lib/clients/declaration.ts';
	import Kbd from '#lib/keys/Kbd.svelte';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { choiceFor, SELF_LABELS } from '#lib/labels/labels.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { STATUS_MAX } from '#lib/data/status.ts';
	import { CORNER_MODES, corner } from '#lib/floor/corner.svelte.ts';
	import HowTo from '#lib/install/HowTo.svelte';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import { watching } from '#lib/news/watch.svelte.ts';
	import { notWatched } from '#lib/news/watch.ts';
	import PushSettings from '#lib/push/PushSettings.svelte';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import StatusChoice from '#lib/settings/StatusChoice.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import { isOut } from '#lib/tour/steps.ts';
	import TourBar from '#lib/tour/TourBar.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import Appearance from '#lib/ui/Appearance.svelte';
	import { DOCK_MODES, DOCK_SIDES, dockFold } from '#lib/ui/dockfold.svelte.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * Everything a person can choose on the site, in one place: their status,
	 * whether other members see where they are, whether people they mute on
	 * Bluesky are hidden from them, notifications on this device, the minimap
	 * in the corner, which rooms say when there is something new in them (on
	 * a page of their own, src/routes/settings/rooms), whether the tour is
	 * out, how and when what happened while they were away is offered
	 * (src/lib/away), how the site looks, whether a phone's dock is folded
	 * into the mark, where Bluesky links open, and the keyboard shortcuts (on
	 * a page of their own too, src/routes/settings/shortcuts). How to put the
	 * site on a phone's home screen, which a suggestion over the page offers
	 * once (src/lib/install), is kept here for whenever it is wanted after
	 * that. And where all of that is kept: in this browser, and, once they
	 * sign in, in a private space in their own account, so that every device
	 * they sign in on shares it (src/lib/settings). The minimap, the dock and
	 * the shortcuts are the exceptions, and stay in the browser
	 * (src/lib/floor/corner.svelte.ts, src/lib/ui/dockfold.svelte.ts,
	 * src/lib/keys). So are notifications, which belong to each device
	 * (src/lib/push).
	 */

	const now = $derived(access());
	const member = $derived(now.kind === 'member');

	/** How many shortcuts have keys other than the site's own. */
	const rebound = $derived(Object.keys(keys.prefs.bound).length);

	/** Which rooms only count, which are muted, and whether the pointers (Home's pulls) are on, in words. */
	const roomsChosen = $derived.by(() => {
		const { count, mute } = notWatched(watching.chosen);
		const names = (rooms: { name: string }[]) =>
			new Intl.ListFormat('en', { type: 'conjunction' }).format(rooms.map((room) => room.name));
		const said = [
			watching.pulls ? '' : 'The pointers are off.',
			mute.length ? `You’ve muted ${names(mute)}.` : '',
			count.length
				? `${names(count)} only ${count.length === 1 ? 'counts' : 'count'}, without a pointer.`
				: ''
		].filter(Boolean);
		return said.length ? said.join(' ') : 'You watch every room.';
	});

	/** Whether the tour is out, and how far round it they are. */
	const tourOut = $derived(isOut(tour.record));
	const tourAt = $derived(guide.progress);

	/** An app picked here that their declaration doesn't name yet: what Publish would publish. */
	const toPublish = $derived(
		client.picked && isClient(client.picked) && !declares(declaration.record, client.picked)
			? client.picked
			: null
	);
	/** Who is hidden from them in the rooms: by name for those they block or mute, a count for those who block them. */
	const names = (why: 'blocking' | 'muted') =>
		hidden.list
			.filter((one) => one.why === why)
			.map((one) => nameOf(one.did))
			.sort((a, b) => a.localeCompare(b));
	const youBlock = $derived(names('blocking'));
	const youMute = $derived(names('muted'));
	const blockYou = $derived(hidden.list.filter((one) => one.why === 'blockedBy').length);
	const and = new Intl.ListFormat('en', { type: 'conjunction' });

	/** What they chose on Bluesky for each kind of picture under a warning, in a word. */
	const CHOSEN = { show: 'Shown', warn: 'Covered', hide: 'Left out' } as const;

	/** Whether something picked here (an app, or asking) overrides what their declaration says. */
	const differs = $derived(
		client.picked !== null && client.declared !== null && client.picked !== client.declared.waypoint
	);
</script>

<svelte:head>
	<title>Settings · {SITE_NAME}</title>
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Yours</p>
		<h1 class="display">Settings</h1>
		<p class="lede">
			{#if settings.inAccount}
				Kept in your own account, so every device you sign in on shares them.
			{:else if account.status === 'in'}
				Kept in this browser for now.
			{:else}
				Kept in this browser. Sign in and they follow you to every device you sign in on.
			{/if}
		</p>
	</section>

	<section class="card" aria-labelledby="status-title">
		<h2 id="status-title">Your status</h2>
		{#if member}
			<div class="presence">
				<StatusChoice named={false} />
			</div>
			<p>
				An emoji and a few words, up to {STATUS_MAX} characters, that other members see beside your name
				and your disc while you have the site open. Set it for a while or until you clear it. It is kept
				in your account, so every device you sign in on shows the same one.
			</p>
			<p class="small muted">
				It travels with where you are, so while you hide where you are, nobody sees it.
			</p>
		{:else}
			<p>
				Members can show an emoji and a few words beside their name while they’re around. Once
				you’re a member, this is where you set yours.
			</p>
		{/if}
	</section>

	<section class="card" aria-labelledby="presence-title">
		<h2 id="presence-title">Who sees where you are</h2>
		{#if member}
			<div class="presence">
				<PresenceChoice status={false} />
			</div>
			{#if !settings.known}
				<!-- The choice itself says it is still reading. -->
			{:else if !settings.hidden}
				<p>
					Other members see your disc in the room you’re in, or in the halls between rooms, while
					you have the site open. Anyone you block on Bluesky, or who blocks you, doesn’t.
				</p>
			{:else}
				<p>
					Nobody sees where you are. The site stops saying which room you’re in, and takes back what
					it last said. You still see yourself on Home, faded, with a dashed edge.
					{#if settings.presenceUntil !== null}
						When the time is up you’re shown again, on every device you’re signed in on.
					{/if}
				</p>
			{/if}
			<p class="small muted">
				Hiding where you are doesn’t hide what you do: a line in the chat or a stroke on the
				whiteboard still shows who made it, and when.
			</p>
		{:else}
			<p>
				Only members of the group see who is around, and each member chooses whether they are seen.
				Once you’re a member, this is where you choose.
			</p>
		{/if}
	</section>

	{#if homeScreen.seen.device || homeScreen.offered || homeScreen.opened}
		<section class="card" id="home-screen" aria-labelledby="home-screen-title">
			<h2 id="home-screen-title">On your home screen</h2>
			{#if homeScreen.opened}
				<p>
					You’re using {SITE_NAME}
					{homeScreen.seen.device ? 'from your home screen' : 'as an installed app'}.
				</p>
			{:else if homeScreen.seen.device && homeScreen.seen.inApp}
				<p>
					{SITE_NAME} can go on your home screen and open from its own icon, like an app. Open this page
					in your phone’s browser to do it: the browser inside another app can’t.
				</p>
			{:else if homeScreen.seen.device}
				<p>
					{SITE_NAME} can go on your home screen and open from its own icon, full screen, without the
					browser around it.
				</p>
				{#if homeScreen.offered}
					<div class="row">
						<button
							class="btn"
							data-size="small"
							type="button"
							onclick={() => homeScreen.install()}
						>
							Install
						</button>
					</div>
				{:else}
					<HowTo seen={homeScreen.seen} signedIn={account.status === 'in'} />
				{/if}
			{:else}
				<p>This browser can install {SITE_NAME} as an app, to open in a window of its own.</p>
				<div class="row">
					<button class="btn" data-size="small" type="button" onclick={() => homeScreen.install()}>
						Install
					</button>
				</div>
			{/if}
		</section>
	{/if}

	<section class="card" id="notifications" aria-labelledby="push-title">
		<h2 id="push-title">Notifications on this device</h2>
		<PushSettings />
	</section>

	{#if account.status === 'in'}
		<section class="card" aria-labelledby="warnings-title">
			<h2 id="warnings-title">Content warnings</h2>
			<p>
				Pictures with a content warning are covered here: in the Feed, and in the rooms where
				members share pictures. The warnings are the same ones Bluesky has.
			</p>
			{#if account.readingLabelPrefs === 'no'}
				<p>
					The site can follow what you’ve chosen on Bluesky, and show, cover or leave out each kind
					the way Bluesky does. Those choices are private, so it asks your permission first. Your
					server hands over all of your Bluesky settings at once: the site keeps the ones about
					warnings while the page is open, drops the rest, and can’t change any of them.
				</p>
				<div class="row">
					<button
						class="btn"
						data-size="small"
						data-kind="primary"
						type="button"
						disabled={account.busy}
						onclick={() => account.allowReadingLabelPrefs()}
					>
						Allow at {account.server ?? 'your server'}
					</button>
				</div>
				<p class="small muted">
					Until then, everything with a warning is covered, with a Show button.
				</p>
			{:else if labelChoices.choices}
				{const choices = $derived(labelChoices.choices)}
				<p>Your choices on Bluesky hold here too:</p>
				<dl class="hidden-now">
					{#each SELF_LABELS as label (label.val)}
						<dt>{label.name}</dt>
						<dd>{CHOSEN[choiceFor(label.val, choices)]}</dd>
					{/each}
				</dl>
				{#if !choices.adult}
					<p>
						Adult content is turned off in your Bluesky settings, so what has a warning for it stays
						out of the lists here, and a link to it opens covered, with no Show button.
					</p>
				{/if}
				<p class="small muted">
					Change them in <a
						href="https://bsky.app/moderation"
						target="_blank"
						rel="noopener noreferrer"
					>
						Bluesky’s moderation settings
					</a>. The site reads them again when you come back to it. You always see what you posted
					yourself.
				</p>
			{:else if labelChoices.status === 'error'}
				<p role="alert">
					Your choices couldn’t be read just now, so everything with a warning is covered. The site
					tries again when you come back to this page.
				</p>
			{:else}
				<p class="small muted" role="status">Reading your choices from Bluesky…</p>
			{/if}
		</section>
	{/if}

	{#if member}
		<section class="card" aria-labelledby="blocks-title">
			<h2 id="blocks-title">Blocks and mutes</h2>
			<p>
				Your Bluesky blocks count here too, both ways. If you block someone, or they block you,
				directly or with a moderation list, neither of you sees the other in the rooms. Where one of
				you wrote, the other sees only “hidden because of a block”, with no name or words, and it
				reads the same whoever blocked. Neither of you sees where the other is. A hidden person’s
				votes in polls still count, without their name.
			</p>

			<h3 class="sub" id="mutes-title">People you mute on Bluesky</h3>
			<div class="modes switch" data-two role="group" aria-labelledby="mutes-title" {@attach thumb}>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={settings.mutes === 'hide'}
					onclick={() => settings.set({ mutes: 'hide' })}
				>
					Hide them
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={settings.mutes === 'show'}
					onclick={() => settings.set({ mutes: 'show' })}
				>
					Show them
				</button>
			</div>
			{#if settings.mutes === 'show'}
				<p>Shown. Muting someone on Bluesky changes nothing in the rooms.</p>
			{:else if account.readingMutes === 'no'}
				<p>
					To hide them, the site needs to see whom you mute. Bluesky keeps that private, so it asks
					your permission first. It reads your mutes and nothing else: it can’t mute or unmute
					anyone.
				</p>
				<div class="row">
					<button
						class="btn"
						data-size="small"
						data-kind="primary"
						type="button"
						disabled={account.busy}
						onclick={() => account.allowReadingMutes()}
					>
						Allow at {account.server ?? 'your server'}
					</button>
				</div>
			{:else if hidden.mutes === 'error'}
				<p role="alert">
					Your mutes couldn’t be read just now. The site tries again in a few minutes.
				</p>
			{:else}
				<p>
					Hidden from you: where they wrote you see a note with a Show button. A mute goes one way
					only: they still see you, and aren’t told.
				</p>
			{/if}

			<h3 class="sub">Hidden from you now</h3>
			{#if hidden.pending}
				<p class="small muted" role="status">
					Checking blocks with {hidden.pending}
					{hidden.pending === 1 ? 'person' : 'people'} in the rooms…
				</p>
			{/if}
			{#if youBlock.length || youMute.length || blockYou}
				<dl class="hidden-now">
					{#if youBlock.length}
						<dt>You block</dt>
						<dd>{and.format(youBlock)}</dd>
					{/if}
					{#if youMute.length}
						<dt>You mute</dt>
						<dd>{and.format(youMute)}</dd>
					{/if}
					{#if blockYou}
						<dt>Block you</dt>
						<dd>{blockYou === 1 ? 'One person' : `${blockYou} people`}</dd>
					{/if}
				</dl>
			{:else if !hidden.pending}
				<p class="small muted">Nobody in the rooms is hidden from you.</p>
			{/if}

			<p class="small muted">
				Each member’s copy of the site does the hiding, for them. The rooms are one space that every
				member can read, so someone using another app could still see what you write there, and
				where you are. A block made in another app holds here within a few minutes, and an unblock
				within about twenty. To keep where you are from everyone, choose Hidden above.
			</p>
		</section>

		<section class="card" aria-labelledby="minimap-title">
			<h2 id="minimap-title">Minimap</h2>
			<p>
				A small map of Home in the bottom corner of every page but Home and About, with a dot for
				everyone who is around. Press a room to go into it, or someone to go to where they are.
				Folded, it’s a button that says how many are around.
			</p>
			<div class="modes switch" role="group" aria-label="The minimap in the corner" {@attach thumb}>
				{#each CORNER_MODES as mode (mode.id)}
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={corner.mode === mode.id}
						onclick={() => corner.set(mode.id)}
					>
						{mode.name}
					</button>
				{/each}
			</div>
			<p class="small muted">
				Kept in this browser only, since how much room a corner has depends on the screen. A phone
				has no corner to spare, so there the minimap is at the top of the list of places, which the
				name of where you are in the dock opens, and on Home in the list of who is around.
			</p>
		</section>

		<section class="card" aria-labelledby="rooms-title">
			<h2 id="rooms-title">Rooms</h2>
			<p>
				A room with something new in it since you last looked says how many on its tile on Home, and
				while its tile is off the screen, a pointer at the edge of Home shows the way to it. Watch a
				room for both, count it without the pointer, or mute it.
			</p>
			<p>{roomsChosen}</p>
			<div class="row">
				<a class="btn" data-size="small" href={resolve('/settings/rooms')}>Choose for each room</a>
			</div>
		</section>

		<section class="card" aria-labelledby="tour-title">
			<h2 id="tour-title">Tour</h2>
			<p>
				A way round the site: it suggests a room to go into next and a few things to try, and ticks
				each off as you do it. While it’s out it has a button beside the name of where you are (on a
				phone, it heads the list of places), and Home ticks off the rooms you’ve been into.
			</p>
			<div class="tour-progress">
				<TourBar rooms={tourAt.rooms} />
				<p class="small mono">
					{tourAt.seen} of {tourAt.rooms.length} rooms, {tourAt.done} of {tourAt.tasks.length} things
					tried
				</p>
			</div>
			<div class="modes switch" data-two role="group" aria-label="The tour" {@attach thumb}>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={tourOut}
					onclick={() => tour.bringBack()}
				>
					Out
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={!tourOut}
					onclick={() => tour.putAway()}
				>
					Put away
				</button>
			</div>
			<p class="small muted">
				How far you’ve got, and whether it’s out, are kept in your account with these settings, so
				every device you sign in on agrees.
			</p>
		</section>

		<section class="card" aria-labelledby="away-title">
			<h2 id="away-title">When you come back</h2>
			<p>
				Back after a while away, the site can tell you what happened in the rooms while you were
				gone: where things were added and how much, when, who took part, and what’s for you.
			</p>
			<div class="away-choice">
				<p class="small muted" id="away-way">Show it as</p>
				<div class="modes switch" role="group" aria-labelledby="away-way" {@attach thumb}>
					{#each AWAY_WAYS as way (way.id)}
						<button
							class="btn"
							data-size="small"
							type="button"
							aria-pressed={away.way === way.id}
							onclick={() => settings.set({ awaySummary: way.id })}
						>
							{way.name}
						</button>
					{/each}
				</div>
			</div>
			{#if away.way !== 'off'}
				<div class="away-choice">
					<p class="small muted" id="away-after">Once I’ve been away for</p>
					<div
						class="modes switch"
						data-two
						role="group"
						aria-labelledby="away-after"
						{@attach thumb}
					>
						{#each AWAY_AFTERS as after (after.id)}
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={away.after === after.id}
								onclick={() => settings.set({ awayAfter: after.id })}
							>
								{after.name}
							</button>
						{/each}
					</div>
				</div>
				<p class="small muted">
					{away.way === 'card'
						? 'A card comes up at the top of the window, with a way to see it or put it away.'
						: 'It comes as one of your notifications instead, and the bell counts it.'}
					Either way, the summary stays in the overview for 12 hours after you come back, under “What
					happened while you were away”. It counts from the last time you were on the site in this browser,
					or looked in a room on any device, whichever was later.
				</p>
			{:else}
				<p class="small muted">
					Nothing is shown when you come back, and it isn’t in the overview either. This browser
					still notes when you were last here, and keeps that to itself, so turning it back on works
					straight away.
				</p>
			{/if}
		</section>
	{/if}

	<section class="card" aria-labelledby="look-title">
		<h2 id="look-title">Appearance</h2>
		<Appearance />
	</section>

	<!-- A wide window has no dock: its tools are in the top corners. -->
	{#if display.phone}
		<section class="card" aria-labelledby="dock-title">
			<h2 id="dock-title">Dock</h2>
			<p>
				The site’s tools sit in a dock along the foot of the screen, where a thumb reaches them, and
				where a thumb can press them by mistake while typing or scrolling. Folded, the dock is only
				the site’s mark, in a bottom corner, with a count on it when you have new notifications.
				What stood above the dock, like who is around on Home, comes down beside it. Press the mark
				and the whole dock comes out. It folds again when you go to another page, press anywhere
				else, or scroll.
			</p>
			<div class="modes switch" data-two role="group" aria-labelledby="dock-title" {@attach thumb}>
				{#each DOCK_MODES as mode (mode.id)}
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={dockFold.mode === mode.id}
						onclick={() => dockFold.set(mode.id)}
					>
						{mode.name}
					</button>
				{/each}
			</div>
			{#if dockFold.mode === 'folded'}
				<h3 class="sub" id="dock-side-title">Which corner</h3>
				<div
					class="modes switch"
					data-two
					role="group"
					aria-labelledby="dock-side-title"
					{@attach thumb}
				>
					{#each DOCK_SIDES as side (side.id)}
						<button
							class="btn"
							data-size="small"
							type="button"
							aria-pressed={dockFold.side === side.id}
							onclick={() => dockFold.setSide(side.id)}
						>
							{side.name}
						</button>
					{/each}
				</div>
			{/if}
			<p class="small muted">
				Kept in this browser only, since it’s about the screen in front of you and the hand you hold
				it in.
			</p>
		</section>
	{/if}

	<section class="card" aria-labelledby="keys-title">
		<h2 id="keys-title">Keyboard shortcuts</h2>
		<p>
			{#if keys.prefs.mode === 'off'}
				Off in this browser.
			{:else}
				{keys.prefs.mode === 'held'
					? `Only those held with ${keys.platform === 'mac' ? '⌘' : 'Ctrl'} are on.`
					: 'On.'}
				Press <Kbd binding="?" /> anywhere for the list of them, and G then a letter to go to a room.
			{/if}
			{#if rebound}
				You’ve changed the keys for {rebound === 1 ? 'one of them' : `${rebound} of them`}.
			{/if}
		</p>
		<div class="row">
			<a class="btn" data-size="small" href={resolve('/settings/shortcuts')}>
				See and change shortcuts
			</a>
		</div>
		<p class="small muted">
			Kept in this browser only, since which keys come easily depends on the keyboard in front of
			you.
		</p>
	</section>

	<section class="card" aria-labelledby="links-title">
		<h2 id="links-title">Bluesky links</h2>
		{#if client.asking}
			<p>
				Pressing a link to a Bluesky profile or post asks which app to open it in, with a short list
				beside the link.
			</p>
		{:else}
			<p>
				Links to Bluesky profiles and posts open in <strong>{client.name}</strong>{client.following
					? ', as your Aturi declaration says'
					: ''}.
			</p>
		{/if}
		<div class="row">
			<button class="btn" data-size="small" type="button" popovertarget="settings-client">
				{client.asking ? 'Choose an app' : 'Choose another app'}
			</button>
		</div>
		<ClientChooser id="settings-client" />

		{#if account.status === 'in'}
			<div class="declared">
				<h3 id="declared-title">Your Aturi declaration</h3>
				{#if declaration.status === 'reading'}
					<p class="small muted">Reading it from your account…</p>
				{:else if declaration.status === 'error'}
					<p class="small muted">It couldn’t be read just now.</p>
				{:else if declaration.entry}
					<p>
						You’ve declared <strong>{describeEntry(declaration.entry)}</strong> for Bluesky links.
					</p>
				{:else}
					<p>You haven’t declared an app for Bluesky links.</p>
				{/if}
				<p class="small muted">
					A declaration is a public record in your account that names the app you open links in.
					Aturi reads it, and so can any other app. This site follows it whenever you haven’t picked
					an app here.
				</p>

				{#if declaration.status === 'read' && toPublish}
					<div class="row">
						<button
							class="btn"
							data-kind="primary"
							data-size="small"
							type="button"
							disabled={declaration.publishing === 'publishing' || account.busy}
							onclick={() => declaration.publish(toPublish)}
						>
							{#if declaration.publishing === 'publishing'}
								Publishing…
							{:else if account.declaring === 'no'}
								Allow at {account.server ?? 'your server'} and publish {client.name}
							{:else}
								Publish {client.name} as your declaration
							{/if}
						</button>
						{#if differs}
							<button
								class="btn"
								data-size="small"
								type="button"
								onclick={() => settings.set({ blueskyClient: null })}
							>
								Follow my declaration here
							</button>
						{/if}
					</div>
					<p class="small muted">
						{#if declaration.record}
							Publishing rewrites that public record. It replaces what it says for Bluesky links{splits(
								declaration.entry
							)
								? ', including your separate choices for phones and computers'
								: ''}, and leaves anything else in it as it is.
						{:else}
							Publishing creates that public record in your account.
						{/if}
						{#if account.declaring === 'no'}
							Your server will ask you first to let this site write that one record.
						{/if}
					</p>
				{:else if differs}
					<div class="row">
						<button
							class="btn"
							data-size="small"
							type="button"
							onclick={() => settings.set({ blueskyClient: null })}
						>
							Follow my declaration here
						</button>
					</div>
				{/if}

				{#if declaration.publishing === 'published'}
					<p class="small" role="status">
						Published. Apps that read declarations will open your links there.
					</p>
				{:else if declaration.publishing === 'failed'}
					<p class="small" role="alert">
						It couldn’t be published just now. Try again in a moment.
					</p>
				{/if}
				<p class="small">
					{#if declaration.record}
						<a href="https://aturi.to/account#clients" rel="noopener noreferrer">
							Change it on Aturi
						</a>, where you can also pick apps for phones and computers apart, or take it down.
					{:else}
						You can also make one on
						<a href="https://aturi.to/account#clients" rel="noopener noreferrer">Aturi</a>, where
						you can pick apps for phones and computers apart.
					{/if}
				</p>
			</div>
		{/if}
	</section>

	<section class="card" aria-labelledby="kept-title">
		<h2 id="kept-title">Where these are kept</h2>
		{#if account.status !== 'in'}
			<p>
				In this browser only. Signed in, they’re kept in a private space in your own account as
				well, and every device you sign in on shares them.
			</p>
			<div class="row">
				<button class="btn" data-size="small" type="button" popovertarget="site-who">
					Sign in
				</button>
			</div>
		{:else if settings.sync === 'reading'}
			<p class="muted">Reading them from your account…</p>
		{:else if settings.inAccount}
			<p>
				In a private space in your own account, at your host, and in this browser. Change something
				here and your other devices take it up the next time you look at them.
			</p>
			<p class="small muted">
				Only you, and apps you let in, can read that space. Your host keeps it as it keeps the rest
				of your account: private, but not encrypted. Choices you haven’t made aren’t written down.
				The same space also keeps how far you’ve read your notifications and when you last looked in
				each room, so your devices agree on what’s new.
			</p>
		{:else if settings.sync === 'denied'}
			<p>
				In this browser for now. You signed in before the site could keep settings in your account.
				Sign in again to let it.
			</p>
			<div class="row">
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
		{:else if settings.sync === 'unsupported'}
			<p>
				In this browser. Your host doesn’t keep private spaces yet, so they can’t go in your
				account.
			</p>
		{:else}
			<p>
				In this browser for now: your account couldn’t be reached just now. What you change holds
				here, and goes to your account once it can be reached.
			</p>
		{/if}
		{#if group.isMember}
			<p class="small muted">
				This browser also keeps a copy of what it last read in the members’ rooms, so they open
				sooner when you come back. Signing out deletes it.
			</p>
		{/if}
	</section>
</div>

<style>
	.page {
		display: grid;
		gap: 20px;
		width: min(720px, calc(100% - 2 * var(--page-edge)));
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

	.presence {
		max-width: 360px;
	}

	.modes {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		max-width: 360px;
	}

	/* A choice with its question over it. */
	.away-choice {
		display: grid;
		gap: 6px;
	}

	.modes[data-two] {
		grid-template-columns: repeat(2, 1fr);
		max-width: 240px;
	}

	.sub {
		font-size: 1rem;
		margin-top: 4px;
	}

	.hidden-now {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 16px;
		margin: 0;
	}

	.hidden-now dt {
		color: var(--text-secondary);
	}

	.hidden-now dd {
		margin: 0;
	}

	.tour-progress {
		display: grid;
		gap: 6px;
		max-width: 360px;
	}

	.tour-progress p {
		color: var(--text-secondary);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.declared {
		display: grid;
		gap: 10px;
		margin-top: 8px;
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}
</style>
