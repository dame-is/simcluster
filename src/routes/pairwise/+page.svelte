<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { gate } from '#lib/atproto/access.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { opens } from '#lib/directory/peek.svelte.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import NoteForm from '#lib/pairwise/NoteForm.svelte';
	import Pair from '#lib/pairwise/Pair.svelte';
	import { pairwise } from '#lib/pairwise/pairwise.svelte.ts';
	import {
		between,
		dateOf,
		howOften,
		inCommon,
		onDay,
		openOn,
		postLink,
		sharing,
		tieOf,
		upFor,
		type Intro,
		type Me,
		type Mode
	} from '#lib/pairwise/room.ts';
	import { roomById } from '#lib/rooms.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	/**
	 * The Pairwise room: one introduction a week to another member, made by
	 * Pairwise (docs/pairwise.md). It opens on whatever is waiting for the
	 * person: the form to join, the day of the next round, or an introduction
	 * to answer. Beside that is the circle, and the introductions before.
	 */
	const room = roomById('pairwise')!;
	/** How often the page reads the room again while it is on the screen. */
	const EVERY_MS = 60_000;

	const inside = $derived(gate(room).kind === 'open');
	const view = $derived(pairwise.view);
	const me = $derived(view?.me ?? null);
	/** Their sign-in doesn't let the site ask Pairwise yet: joining asks for that first. */
	const mustAllow = $derived(account.pairwise === 'no');
	const intro = $derived(view && me && !mustAllow ? openOn(view, clock.now) : null);
	const past = $derived(view?.intros.filter((one) => one !== intro && one.state !== 'your_turn'));
	const waiting = $derived(!mustAllow && !view && !pairwise.failed);

	let editing = $state(false);
	let leaving = $state(false);
	/** Which answer is on its way, for the button that sent it. */
	let saying = $state<'accepted' | 'passed' | null>(null);
	let heading = $state<HTMLHeadingElement>();

	$effect(() => {
		if (!inside) return;
		void account.session;
		void account.pairwise;
		untrack(() => void pairwise.open());
		const again = () => {
			if (document.visibilityState === 'visible') void pairwise.open(EVERY_MS / 2);
		};
		const timer = setInterval(again, EVERY_MS);
		document.addEventListener('visibilitychange', again);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', again);
		};
	});

	/** Whoever pressed a button that has gone is put at the top of what took its place. */
	async function then(done: Promise<unknown>) {
		if (!(await done)) return;
		editing = false;
		leaving = false;
		await tick();
		heading?.focus();
	}

	/** Open or close something in the page, and go on from `there` in it: the button pressed has gone. */
	async function turn(change: () => void, there: string) {
		pairwise.problem = null;
		change();
		await tick();
		document.querySelector<HTMLElement>(there)?.focus();
	}

	function say(id: string, answer: 'accepted' | 'passed') {
		saying = answer;
		void then(pairwise.answer(id, answer));
	}

	const again = () => {
		pairwise.failed = null;
		void pairwise.open();
	};

	const clip = (text: string) => {
		const line = text.replace(/\s+/g, ' ');
		return line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line;
	};
</script>

{#snippet note(label: string, text: string, modes: readonly Mode[])}
	<div class="note">
		<h3>{label}</h3>
		{#if text}<p class="said">{text}</p>{:else}<p class="muted">Nothing written.</p>{/if}
		{#if modes.length}<p class="small muted">Up for {upFor(modes)}</p>{/if}
	</div>
{/snippet}

{#snippet top(title: string, line: string)}
	<h2 tabindex="-1" bind:this={heading}>{title}</h2>
	<p class="lede">{line}</p>
{/snippet}

{#snippet problem()}
	{#if pairwise.problem}<p class="problem" role="alert">{pairwise.problem}</p>{/if}
{/snippet}

{#snippet lookAgain()}
	<div class="row"><button class="btn" type="button" onclick={again}>Look again</button></div>
{/snippet}

{#snippet joining()}
	{@render top(
		'Meet one person here a week',
		'Pairwise looks at what you both like and post on Bluesky, and picks someone in the group you’d get on with.'
	)}
	{#if view?.gate === 'not_member'}
		<p class="notice">
			Pairwise doesn’t find you in the group yet. If you have only just joined it, look again in a
			few minutes.
		</p>
		{@render lookAgain()}
	{:else if view?.gate === 'unavailable'}
		<p class="notice">
			Pairwise can’t check who is in the group at the moment, so nobody new can join. Look again in
			a while.
		</p>
		{@render lookAgain()}
	{:else}
		<NoteForm onsubmit={() => void then(pairwise.join())}>
			<div class="row act">
				<BusyButton
					class="btn"
					data-kind="primary"
					type="submit"
					label="Join"
					doing="Joining"
					busy={pairwise.doing === 'join'}
					disabled={account.busy || !!pairwise.doing}
				/>
				{#if mustAllow}
					<button
						class="btn"
						data-kind="quiet"
						type="button"
						disabled={account.busy}
						onclick={() => void account.allowPairwise()}
					>
						I’m already in it
					</button>
					<span class="small muted beside">
						Either way, {account.server ?? 'your server'} asks you to allow Pairwise first.
					</span>
				{/if}
			</div>
		</NoteForm>
	{/if}
{/snippet}

{#snippet resting(mine: Me)}
	{const words = $derived(between({ ...view!, me: mine }, clock.now))}
	{@render top(words[0], words[1])}
	{#if editing}
		<NoteForm onsubmit={() => void then(pairwise.change())}>
			<div class="row act">
				<BusyButton
					class="btn"
					data-kind="primary"
					type="submit"
					label="Save"
					doing="Saving"
					busy={pairwise.doing === 'updateMe'}
					disabled={!!pairwise.doing}
				/>
				<button
					class="btn"
					data-kind="quiet"
					type="button"
					onclick={() => void turn(() => (editing = false), '#pw-edit')}
				>
					Cancel
				</button>
			</div>
		</NoteForm>
	{:else}
		{@render note('Your note', mine.note, mine.modes)}
		{#if !leaving}{@render problem()}{/if}
		<div class="row act">
			<button
				class="btn"
				id="pw-edit"
				type="button"
				onclick={() =>
					void turn(() => {
						pairwise.edit();
						editing = true;
					}, '.pw textarea')}
			>
				Edit your note
			</button>
			<BusyButton
				class="btn"
				data-kind={mine.paused ? 'primary' : 'quiet'}
				type="button"
				label={mine.paused ? 'Come back in' : 'Sit out for now'}
				doing={mine.paused ? 'Coming back' : 'Sitting out'}
				busy={pairwise.doing === 'updateMe'}
				disabled={!!pairwise.doing}
				onclick={() => void then(pairwise.pause(!mine.paused))}
			/>
		</div>
	{/if}
{/snippet}

{#snippet liked(one: Intro)}
	{#if one.posts.length}
		<div class="note">
			<h3>Posts you both liked</h3>
			<ul class="posts">
				{#each one.posts as post (post.uri)}
					{const href = $derived(postLink(post.uri))}
					<li>
						{#if href}
							<a href={client.link(href)} rel="noopener noreferrer">{clip(post.text)}</a>
						{:else}{clip(post.text)}{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
{/snippet}

{#snippet introduced(one: Intro)}
	{#if one.them}
		{const them = $derived(one.them)}
		{const calls = $derived(one.modes.includes('call') && !!me?.modes.includes('call'))}
		<div class="who">
			<Disc
				author={{ id: them.did, name: them.name }}
				picture={them.avatar ?? undefined}
				size={52}
			/>
			<div>
				{@render top(
					`Meet ${them.name}`,
					`${them.handle ? `@${them.handle} · ` : ''}You both said yes.`
				)}
			</div>
		</div>
		<p>{inCommon(one)}</p>
		{@render note('Their note', one.note, one.modes)}
		{#if one.opener}
			<div class="note">
				<h3>A first line, if you’d like one</h3>
				<p class="said">{one.opener}</p>
			</div>
		{/if}
		{@render liked(one)}
		<div class="row act">
			<a class="btn" data-kind="primary" href={client.profile(them.did)} rel="noopener noreferrer">
				Say hi {client.inApp}
			</a>
			<button class="btn" type="button" {@attach opens(them.did, them.name)}>See their card</button>
			{#if one.url}
				<a class="btn" href={one.url} rel="noopener noreferrer">
					{calls ? 'Call on Pairwise' : 'Open on Pairwise'}
				</a>
			{/if}
		</div>
	{:else if one.state === 'waiting'}
		{@render top(
			'You said yes',
			`If they do too, you’ll both see who it is. If not, this closes ${onDay(one.expiresAt, clock.now)} and nothing is said.`
		)}
		{@render note('Their note', one.note, one.modes)}
	{:else}
		{@render top(sharing(one), inCommon(one))}
		{@render note('Their note', one.note, one.modes)}
		{@render liked(one)}
		{#if !leaving}{@render problem()}{/if}
		<div class="row act">
			<BusyButton
				class="btn"
				data-kind="primary"
				type="button"
				label="Yes, introduce us"
				doing="Saying yes"
				busy={pairwise.doing === 'answerIntro' && saying === 'accepted'}
				disabled={!!pairwise.doing}
				onclick={() => say(one.id, 'accepted')}
			/>
			<BusyButton
				class="btn"
				type="button"
				label="Pass"
				doing="Passing"
				busy={pairwise.doing === 'answerIntro' && saying === 'passed'}
				disabled={!!pairwise.doing}
				onclick={() => say(one.id, 'passed')}
			/>
			<span class="small muted beside">
				Passing is private. Open until {onDay(one.expiresAt, clock.now).replace(/^on /, '')}.
			</span>
		</div>
	{/if}
{/snippet}

<RoomShell {room} opening={waiting ? { text: 'Asking Pairwise…' } : null}>
	{#snippet bones()}
		<div class="pw">
			<div class="card main">
				<div class="top"><i class="bone drawing" data-shape="block"></i></div>
				<div class="under">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="70%"></i></h2>
					<p class="lede">
						<i class="bone" style:--bone-w="94%"></i>
						<i class="bone" style:--bone-w="48%"></i>
					</p>
					<div class="note">
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h3><i class="bone" style:--bone-w="6em"></i></h3>
						<p class="said"><i class="bone" style:--bone-w="82%"></i></p>
					</div>
					<i class="bone" data-shape="block" style:--bone-w="10em"></i>
				</div>
			</div>
			<div class="side">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="7em"></i></h3>
				{#each [60, 78, 52] as w (w)}<p><i class="bone" style:--bone-w="{w}%"></i></p>{/each}
			</div>
		</div>
	{/snippet}

	{#if pairwise.failed && !mustAllow}
		<div class="card say">
			{#if pairwise.failed === 'shut'}
				<h2>Not open yet</h2>
				<p>Pairwise hasn’t opened its circle for the group. Once it has, you can join it here.</p>
			{:else}
				<h2>Pairwise can’t be reached</h2>
				<p>It didn’t answer, or your server didn’t. Nothing of yours is lost.</p>
			{/if}
			{@render lookAgain()}
		</div>
	{:else}
		<div class="pw">
			<section class="card main" aria-label={intro ? 'Your introduction' : 'Pairwise'}>
				<div class="top">
					<Pair ties={intro ? intro.interests.map(tieOf) : null} met={!!intro?.them} />
				</div>
				<div class="under">
					{#if intro}{@render introduced(intro)}
					{:else if me && !mustAllow}{@render resting(me)}
					{:else}{@render joining()}{/if}
				</div>
			</section>

			<aside class="side" aria-label="The circle">
				{#if view && !mustAllow}
					<h3>This circle</h3>
					<dl>
						<div>
							<dt>Members</dt>
							<dd>{count(view.circle.members, 'person', 'people')} from the group</dd>
						</div>
						<div>
							<dt>Next round</dt>
							<dd>
								{view.circle.paused
									? 'On hold'
									: view.circle.nextRoundAt > clock.now
										? dateOf(view.circle.nextRoundAt)
										: 'Now'}
							</dd>
						</div>
						<div>
							<dt>How often</dt>
							<dd class="often">{howOften(view.circle.everyDays)}</dd>
						</div>
					</dl>
				{/if}
				{#if past?.length && me && !mustAllow}
					<h3>Before</h3>
					<ul class="past">
						{#each past.slice(0, 12) as one (one.id)}
							<li>
								{#if one.them}
									<PeekButton did={one.them.did} name={one.them.name}>
										<strong>{one.them.name}</strong>
									</PeekButton>
								{:else}
									<span class="muted">{one.state === 'waiting' ? 'Waiting' : 'Closed'}</span>
								{/if}
								<span class="small muted">{dateOf(one.createdAt)}</span>
							</li>
						{/each}
					</ul>
				{/if}
				{#if !me || mustAllow}
					<h3>What Pairwise reads</h3>
					<p class="small">
						Your public likes, posts, follows and blocks on Bluesky. It never posts, and nobody here
						is told that you joined.
					</p>
					<p class="small">
						What you write here is kept by Pairwise, not in the group’s space. The next person
						you’re introduced to sees your note, and not your name.
					</p>
				{/if}
				<p class="small muted">
					Pairwise is a site of its own, at
					<a href="https://pairwise.social" rel="noopener noreferrer">pairwise.social</a>. Your
					introductions show there too, and it is where to make a call, report someone, or change
					what you are told about.
				</p>
				{#if me && !mustAllow}
					{#if leaving}
						<div
							class="leave"
							id="pw-leaving"
							role="group"
							aria-label="Leave the circle"
							tabindex="-1"
						>
							<p class="small">
								Leave the circle? Nobody new is introduced to you, and your note is taken down.
							</p>
							{@render problem()}
							<div class="row">
								<BusyButton
									class="btn"
									data-size="small"
									type="button"
									label="Leave"
									doing="Leaving"
									busy={pairwise.doing === 'leave'}
									disabled={!!pairwise.doing}
									onclick={() => void then(pairwise.leave())}
								/>
								<button
									class="btn"
									data-size="small"
									data-kind="quiet"
									type="button"
									onclick={() => void turn(() => (leaving = false), '#pw-leave')}
								>
									Stay
								</button>
							</div>
						</div>
					{:else}
						<button
							class="btn out"
							id="pw-leave"
							data-size="small"
							data-kind="quiet"
							type="button"
							onclick={() => void turn(() => (leaving = true), '#pw-leaving')}
						>
							Leave the circle
						</button>
					{/if}
				{/if}
			</aside>
		</div>
	{/if}
</RoomShell>

<style>
	.pw {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 7);
		gap: var(--cell);
		align-items: start;
	}

	.main {
		overflow: hidden;
	}

	/* The two of you stand on the room's paper, so its lines carry on through the card. */
	.top {
		background:
			linear-gradient(var(--grid-line) 1px, transparent 1px) 0 -1px / var(--cell) var(--cell),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px) -1px 0 / var(--cell) var(--cell),
			var(--bg-primary);
		border-bottom: 1px solid var(--border-subtle);
	}

	/* As tall as the drawing it waits for (src/lib/pairwise/Pair.svelte). */
	.top .drawing {
		box-sizing: content-box;
		width: min(100%, 760px);
		height: auto;
		aspect-ratio: 720 / 250;
		margin-inline: auto;
		padding-block: 12px;
		background: none;
	}

	.under {
		display: grid;
		gap: 14px;
		padding: 24px 28px 28px;
	}

	h2 {
		font-size: 1.9rem;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	h2:focus-visible {
		outline-offset: 4px;
	}

	.lede {
		max-width: 58ch;
		font-size: 1.05rem;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.who {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 14px;
		align-items: center;
	}

	.who > div {
		display: grid;
		gap: 4px;
	}

	.note {
		display: grid;
		gap: 4px;
		padding-top: 14px;
		border-top: 1px solid var(--border-subtle);
	}

	.said {
		max-width: 58ch;
		font-size: 1.15rem;
		line-height: 1.45;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.posts {
		display: grid;
		gap: 6px;
		max-width: 68ch;
	}

	.posts li {
		overflow-wrap: anywhere;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.act {
		margin-top: 10px;
	}

	.beside {
		margin-left: 6px;
	}

	.problem {
		color: var(--danger);
	}

	.notice {
		max-width: 58ch;
		padding: 12px 14px;
		border: 1px solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.side {
		display: grid;
		gap: 10px;
	}

	.side h3:not(:first-child) {
		margin-top: 14px;
	}

	dl {
		display: grid;
		gap: 8px;
	}

	dt {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	dd {
		font-weight: 600;
	}

	.often::first-letter {
		text-transform: uppercase;
	}

	.past {
		display: grid;
		gap: 6px;
	}

	.past li {
		display: flex;
		gap: 12px;
		align-items: baseline;
		justify-content: space-between;
		overflow-wrap: anywhere;
	}

	.past .small {
		flex: none;
	}

	.leave {
		display: grid;
		gap: 8px;
	}

	.out {
		justify-self: start;
		margin-left: -11px;
	}

	.say {
		display: grid;
		gap: 12px;
		max-width: 640px;
		padding: 24px 28px;
	}

	@media (max-width: 760px) {
		.pw {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}

		.under,
		.say {
			padding: 18px 16px 20px;
		}

		h2 {
			font-size: 1.55rem;
		}

		.beside {
			width: 100%;
			margin-left: 0;
		}

		.out {
			margin-left: -13px;
		}
	}
</style>
