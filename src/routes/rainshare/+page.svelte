<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access, isAdmin } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { GROUP, RAINSHARE } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import {
		changed,
		httpLink,
		isOpen,
		sectionsOf,
		STATUS_WORDS,
		type Ask
	} from '#lib/rainshare/board.ts';
	import {
		alarming,
		askPage,
		brief,
		concerns,
		COMMENT,
		describeSubject,
		groupPage,
		jobAndNotes,
		records,
		SEED,
		TAKE,
		TAKE_DAYS_DEFAULT,
		whereText,
		type Written
	} from '#lib/rainshare/kit.js';
	import AskForm from '#lib/rainshare/AskForm.svelte';
	import { isForSite } from '#lib/rainshare/draft.ts';
	import { markdown } from '#lib/rainshare/markdown.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { GROUP_NAME, REPO_URL } from '#lib/site.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Compose, { bones as composeBones } from '#lib/ui/Compose.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fresh, moved } from '#lib/ui/motion.ts';

	import RoomShell from '#lib/ui/RoomShell.svelte';

	/**
	 * Rainshare, for the group's members: things someone wants made or needs
	 * a hand with, and the members whose agents help. The asks are
	 * Rainshare's own records, kept in the group's Rainshare board space, so
	 * the same board is on rainshare.dev for members signed in there with
	 * their groups. Here a member can ask (#lib/rainshare/AskForm.svelte),
	 * copy the prompt for their agent, say they are on it, turn in a pull
	 * request and talk it over; for anything more the room links out to
	 * rainshare.dev.
	 *
	 * `?suggest` in the address opens the form ready for a suggestion for
	 * the site, so other pages can link to it.
	 *
	 * Who may read the board is the group's host's to decide, not this
	 * page's: it shows what the space hands back, and says why when it
	 * hands back nothing.
	 */

	const room = roomById('rainshare')!;

	// The board opens for a member when they come in, and stays open while they are one.
	$effect(() => {
		const session = account.session;
		const member = access().kind === 'member';
		untrack(() => void rainshare.connect(session, member));
	});

	const space = $derived(rainshare.space);
	const status = $derived(space?.showing ?? 'opening');
	const asks = $derived(space?.asks ?? []);
	const viewer = $derived(account.did);
	const sections = $derived(sectionsOf(asks));
	const finished = $derived(asks.filter((ask) => !isOpen(ask)));
	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);

	const openId = $derived(page.url.searchParams.get('ask'));
	const open = $derived(asks.find((ask) => ask.id === openId) ?? null);
	const linkTo = (id: string) => resolve(`/rainshare?ask=${encodeURIComponent(id)}`);

	const by = (did: string): Author => ({ id: did, name: nameOf(did) });
	const at = (w: Written) => {
		const when = Date.parse(String(w.value.createdAt ?? ''));
		return Number.isFinite(when) ? when : 0;
	};

	/* ── Asking ── */

	let compose = $state<ReturnType<typeof Compose>>();
	let askForm = $state<ReturnType<typeof AskForm>>();
	const forSite = $derived(asks.filter((ask) => isOpen(ask) && isForSite(ask.value.subject)));

	/** Open the form for a suggestion for the site: the sheet on a phone, the card beside the list otherwise. */
	function suggest() {
		if (display.phone) compose?.open();
		void askForm?.suggest();
	}

	// Come from a link to suggest something for the site (/rainshare?suggest): once the form is there.
	const suggesting = $derived(page.url.searchParams.has('suggest'));
	$effect(() => {
		if (suggesting && askForm) untrack(suggest);
	});

	const asked = (id: string) => goto(linkTo(id));

	/** Why the last write didn't save, taken from the board so it shows beside what was pressed. */
	function whyNot(): string {
		const why = space?.error ?? 'That didn’t save. Try again in a moment.';
		space?.dismiss();
		return why;
	}

	/* ── Helping, and looking after your own ask ── */

	const flags = $derived(open ? concerns(open.value) : []);
	const prompt = $derived(open ? brief(open, { viewer }) : '');
	const mineTake = $derived(
		open && viewer ? (open.takes.find((take) => take.repo === viewer) ?? null) : null
	);
	const where = $derived(open?.value.subject ? whereText(open.value) : '');
	const job = $derived(
		open && (open.value.size || open.value.wants) ? jobAndNotes(open.value) : ''
	);
	const accepted = $derived(new Set((open?.value.sproutedWith ?? []).map((ref) => ref.uri)));

	let busy = $state<string | null>(null);
	let copied = $state<'yes' | 'no' | null>(null);
	/** For an ask Rainshare's checks flagged: that the warning was seen, so the next press copies it. */
	let warned = $state(false);
	let pull = $state('');
	let note = $state('');
	let said = $state('');
	let sure = $state(false);
	let actError = $state<string | null>(null);

	// Going to another ask starts its forms afresh.
	$effect(() => {
		void openId;
		untrack(() => {
			pull = note = said = '';
			sure = warned = false;
			copied = actError = null;
		});
	});

	/**
	 * Run one of the ask's actions, one at a time. It says why when the kit
	 * refuses what was given, or the board when the write didn't save (`run`
	 * gives back null or false).
	 */
	async function act(name: string, run: () => Promise<unknown>) {
		if (busy) return;
		busy = name;
		actError = null;
		try {
			const done = await run();
			if (done === null || done === false) actError = whyNot();
		} catch (e) {
			actError = e instanceof Error ? e.message : String(e);
		} finally {
			busy = null;
		}
	}

	async function copyPrompt() {
		// As Rainshare does before sending a flagged ask: say so once, and copy it on the second press.
		if (alarming(flags) && !warned) {
			warned = true;
			return;
		}
		try {
			await navigator.clipboard.writeText(prompt);
			copied = 'yes';
		} catch {
			copied = 'no';
		}
	}

	const onIt = (ask: Ask) =>
		act('take', () =>
			space!.write(records.take({ seed: records.strongRef(ask), days: TAKE_DAYS_DEFAULT }))
		);

	const letGo = (take: Written) => act('drop', () => space!.remove(TAKE, take.rkey));

	function turnIn(event: SubmitEvent, ask: Ask) {
		event.preventDefault();
		void act('deliver', async () => {
			const record = records.delivery({
				seed: records.strongRef(ask),
				take: mineTake ? records.strongRef(mineTake) : undefined,
				url: pull.trim(),
				note: note.trim() || undefined
			});
			const id = await space!.write(record);
			if (id) pull = note = '';
			return id;
		});
	}

	function reply(event: SubmitEvent, ask: Ask) {
		event.preventDefault();
		void act('comment', async () => {
			const record = records.comment({ seed: records.strongRef(ask), text: said.trim() });
			const id = await space!.write(record);
			if (id) said = '';
			return id;
		});
	}

	const setState = (ask: Ask, state: 'open' | 'closed') =>
		act(state, () => space!.write(changed(ask, { state }), ask.rkey));

	const accept = (ask: Ask, delivery: Written) =>
		act('accept', () =>
			space!.write(
				changed(ask, { state: 'sprouted', sproutedWith: [records.strongRef(delivery)] }),
				ask.rkey
			)
		);

	const forget = (ask: Ask) =>
		act('delete', async () => {
			const gone = await space!.remove(SEED, ask.rkey);
			if (gone) goto(resolve('/rainshare'));
			return gone;
		});

	const unsay = (comment: Written) => act('unsay', () => space!.remove(COMMENT, comment.rkey));

	/** A take's day, as a date: "until 3 January". */
	const until = (take: Written) => {
		const day = Date.parse(String(take.value.until ?? ''));
		return Number.isFinite(day)
			? `until ${new Date(day).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`
			: '';
	};
</script>

{#snippet links(ask: Ask)}
	{const out = $derived(askPage(ask.uri))}
	{#if out}
		<a href={out} rel="noopener">Open it on rainshare.dev</a>
	{/if}
{/snippet}

{#snippet entry(ask: Ask)}
	<a href={linkTo(ask.id)}>
		<span class="t">{ask.value.title}</span>
		{#if ask.value.subject}
			<span class="small muted where">{whereText(ask.value)}</span>
		{/if}
		<span class="meta">
			<Byline by={by(ask.repo)} at={ask.at} peek={false} />
			<span class="pills">
				{#if isForSite(ask.value.subject)}<span class="pill" data-site>For this site</span>{/if}
				<span class="pill" data-status={ask.status}>{STATUS_WORDS[ask.status]}</span>
			</span>
		</span>
	</a>
{/snippet}

<RoomShell
	{room}
	title={open ? open.value.title : room.name}
	opening={status === 'opening' ? { text: 'Opening the board…', progress: space?.progress } : null}
	awaited={space?.awaited}
>
	{#snippet bones()}
		{#if openId}
			<div class="rainshare" data-view="ask">
				<div class="ask">
					<div class="card post" data-first>
						<i class="bone" data-shape="block" style:--bone-w="7em" style:--bone-h="22px"></i>
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h2><i class="bone" style:--bone-w="64%"></i></h2>
						<div class="by">
							<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
							<i class="bone" style:--bone-w="11em"></i>
						</div>
						<div>
							<i class="bone"></i>
							<i class="bone" style:--bone-w="92%"></i>
							<i class="bone" style:--bone-w="96%"></i>
							<i class="bone" style:--bone-w="48%"></i>
						</div>
					</div>
				</div>
				<div class="side">
					<div class="card part">
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h3><i class="bone" style:--bone-w="7em"></i></h3>
						<p class="small">
							<i class="bone"></i>
							<i class="bone" style:--bone-w="92%"></i>
							<i class="bone" style:--bone-w="64%"></i>
						</p>
						<i class="bone" data-shape="block" style:--bone-w="72%"></i>
					</div>
				</div>
			</div>
		{:else}
			<div class="rainshare">
				<ul class="list">
					{#each [58, 72, 44, 66] as w (w)}
						<li class="card">
							<span class="entry">
								<span class="t"><i class="bone" style:--bone-w="{w}%"></i></span>
								<span class="meta">
									<i class="bone" style:--bone-w="10em"></i>
									<i class="bone" data-shape="block" style:--bone-w="7em" style:--bone-h="22px"></i>
								</span>
							</span>
						</li>
					{/each}
				</ul>
				{@render composeBones()}
			</div>
		{/if}
	{/snippet}

	{#if space?.error && (status === 'live' || status === 'error')}
		<p class="notice" role="alert">
			<span>{space.error}</span>
			<button class="btn" data-size="small" data-kind="quiet" onclick={() => space?.dismiss()}>
				OK
			</button>
		</p>
	{/if}

	{#if status === 'missing'}
		<div class="card say">
			<h2 class="display">No board to open</h2>
			<p>
				{groupName} hasn’t made its Rainshare board yet, or doesn’t let you read it. Once it has one,
				what members ask here is shared between them, and nobody else can read it.
			</p>
			{#if isAdmin()}
				<p class="small">
					As an admin, you can make it on canopy.site. It’s a space of the type
					<code>dev.rainshare.board</code> with the key <code>self</code>, which members may read
					and write. <a href="{REPO_URL}/blob/main/docs/atproto.md">More on the spaces</a>.
				</p>
			{/if}
			<div class="row">
				<a class="btn" href={groupPage(GROUP.handle)} rel="noopener">The board on rainshare.dev</a>
			</div>
		</div>
	{:else if status === 'denied'}
		<div class="card say">
			<h2 class="display">One more step</h2>
			<p>
				{space?.error ??
					'Your sign-in does not allow the Rainshare board yet. Sign out and in again to grant it.'}
			</p>
			<div class="row">
				<button
					class="btn"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.signInAgain()}
				>
					Sign in again
				</button>
			</div>
		</div>
	{:else if openId}
		<div class="rainshare" data-view="ask">
			<div class="ask">
				{#if open}
					<article class="card post" data-first>
						<div class="head">
							<span class="pill" data-status={open.status}>{STATUS_WORDS[open.status]}</span>
							{#if open.mine}<span class="small muted">You asked</span>{/if}
							<ModMenu
								class="by-more"
								collection={RAINSHARE.collections.seed}
								id={open.id}
								uri={open.uri}
								by={by(open.repo)}
								what="this ask"
								link={linkTo(open.id)}
							/>
						</div>
						<h2 class="display">{open.value.title}</h2>
						<div class="by">
							<Disc author={by(open.repo)} size={26} peek /><Byline
								by={by(open.repo)}
								at={open.at}
							/>
						</div>
						{#if where || job}
							<dl class="facts">
								{#if where}
									{const subject = $derived(describeSubject(open.value.subject))}
									<dt>Where</dt>
									<dd>
										{#if subject?.href && httpLink(subject.href)}
											<a href={httpLink(subject.href)} rel="noopener noreferrer">{where}</a>
										{:else}
											{where}
										{/if}
									</dd>
								{/if}
								{#if job}
									<dt>The job</dt>
									<dd>{job}</dd>
								{/if}
							</dl>
						{/if}
						{#if flags.length}
							<div class="flags" data-high={alarming(flags) || undefined}>
								<p>
									<strong>
										{alarming(flags)
											? 'Rainshare’s checks found something aimed at agents in this ask.'
											: 'Rainshare’s checks flagged something to look at before you send this to an agent.'}
									</strong>
								</p>
								<ul>
									{#each flags as flag, i (i)}<li>{flag.said}</li>{/each}
								</ul>
							</div>
						{/if}
						{#if open.value.spec}
							<!-- Only a renderer's own tags, with links to http(s) only (#lib/rainshare/markdown.ts). -->
							<div class="spec">{@html markdown(open.value.spec)}</div>
						{/if}
						{#if open.value.specUrl && httpLink(open.value.specUrl)}
							<p class="small">
								<a href={httpLink(open.value.specUrl)} rel="noopener noreferrer">
									More on what’s wanted
								</a>
							</p>
						{/if}
						<p class="small">{@render links(open)}</p>
					</article>

					{#if open.deliveries.length}
						<section class="card part" aria-labelledby="rs-turned-in">
							<h3 id="rs-turned-in">Turned in</h3>
							<ul class="turned">
								{#each open.deliveries as d (d.uri)}
									{const href = $derived(httpLink(d.value.url))}
									<li in:fresh>
										<div class="by">
											<Disc author={by(d.repo)} size={22} peek /><Byline
												by={by(d.repo)}
												at={at(d)}
											/>
											{#if accepted.has(d.uri)}
												<span class="pill" data-status="done">This did it</span>
											{/if}
											<ModMenu
												class="by-more"
												collection={RAINSHARE.collections.delivery}
												id="{d.repo}/{d.rkey}"
												uri={d.uri}
												by={by(d.repo)}
												what="this work"
											/>
										</div>
										{#if href}
											<a class="out" {href} rel="noopener noreferrer">{href}</a>
										{:else}
											<span class="muted small">Turned in on Rainshare, without a link here.</span>
										{/if}
										{#if d.value.note}<p class="text small">{String(d.value.note)}</p>{/if}
										{#if open.mine && open.status !== 'done' && open.status !== 'closed'}
											<button
												class="btn"
												data-size="small"
												type="button"
												disabled={!!busy}
												onclick={() => accept(open, d)}
											>
												{busy === 'accept' ? 'Saving…' : 'This did it'}
											</button>
										{/if}
									</li>
								{/each}
							</ul>
						</section>
					{/if}

					{#key open.id}
						<h3 class="talk">{count(open.comments?.length ?? 0, 'comment')}</h3>
						{#each open.comments ?? [] as c (c.uri)}
							<article class="card post talk" in:fresh>
								<div class="by">
									<Disc author={by(c.repo)} size={26} peek /><Byline by={by(c.repo)} at={at(c)} />
									{#if c.repo === viewer}
										<button
											class="btn"
											data-size="small"
											data-kind="quiet"
											type="button"
											disabled={!!busy}
											onclick={() => unsay(c)}
										>
											Delete
										</button>
									{:else}
										<ModMenu
											class="by-more"
											collection={RAINSHARE.collections.comment}
											id="{c.repo}/{c.rkey}"
											uri={c.uri}
											by={by(c.repo)}
											what="this comment"
										/>
									{/if}
								</div>
								<p class="text">{String(c.value.text)}</p>
							</article>
						{/each}
					{/key}

					<div class="card form talk">
						<form onsubmit={(e) => reply(e, open)}>
							<label class="label" for="rs-comment">Say something about it</label>
							<textarea
								id="rs-comment"
								class="field"
								rows="3"
								maxlength="10000"
								bind:value={said}
								required></textarea>
							<button
								class="btn"
								data-kind="primary"
								type="submit"
								disabled={!said.trim() || !!busy}
							>
								{busy === 'comment' ? 'Posting…' : 'Post comment'}
							</button>
						</form>
					</div>
				{:else}
					<div class="card post">
						<h2>That ask is not here</h2>
						<p class="muted">
							Whoever asked may have deleted it, or the group took it down. Or the board is still
							being read: give it a moment.
						</p>
						<p><a href={resolve('/rainshare')}>Everything asked</a></p>
					</div>
				{/if}
			</div>

			{#if open}
				<aside class="side" {@attach fades}>
					{#if actError}
						<p class="notice" role="alert"><span>{actError}</span></p>
					{/if}

					{#if open.mine}
						<section class="card part" aria-labelledby="rs-yours">
							<h3 id="rs-yours">Your ask</h3>
							<div class="row">
								{#if open.status === 'closed'}
									<button
										class="btn"
										type="button"
										disabled={!!busy}
										onclick={() => setState(open, 'open')}
									>
										{busy === 'open' ? 'Reopening…' : 'Reopen it'}
									</button>
								{:else if open.status !== 'done'}
									<button
										class="btn"
										type="button"
										disabled={!!busy}
										onclick={() => setState(open, 'closed')}
									>
										{busy === 'closed' ? 'Closing…' : 'Close it'}
									</button>
								{/if}
								{#if sure}
									<button
										class="btn gone"
										type="button"
										disabled={!!busy}
										onclick={() => forget(open)}
									>
										{busy === 'delete' ? 'Deleting…' : 'Delete it for good'}
									</button>
									<button
										class="btn"
										data-kind="quiet"
										type="button"
										onclick={() => (sure = false)}
									>
										Keep it
									</button>
								{:else}
									<button class="btn" data-kind="quiet" type="button" onclick={() => (sure = true)}>
										Delete
									</button>
								{/if}
							</div>
							{#if open.deliveries.length && open.status !== 'done' && open.status !== 'closed'}
								<p class="small muted">
									When something turned in does what you asked, press “This did it” beside it.
								</p>
							{/if}
						</section>
					{/if}

					{#if open.status !== 'done' && open.status !== 'closed'}
						<section class="card part" aria-labelledby="rs-help">
							<h3 id="rs-help">{open.mine ? 'Your own agent' : 'Help with this'}</h3>
							<p class="small">
								Copy the prompt and give it to {open.mine ? 'an' : 'your'} agent. It has the ask, where
								the work is, and Rainshare’s rules for agents around what was asked.
							</p>
							{#if warned}
								<p class="small">
									Rainshare’s checks flagged this ask (above). Your agent will be told about it too.
								</p>
							{/if}
							<div class="row">
								<button class="btn" data-kind="primary" type="button" onclick={copyPrompt}>
									{copied === 'yes'
										? 'Copied'
										: warned
											? 'Copy it anyway'
											: 'Copy the prompt for your agent'}
								</button>
							</div>
							{#if copied === 'no'}
								<p class="small muted">
									Your browser wouldn’t copy it. It’s below to copy by hand.
								</p>
							{/if}
							<details open={copied === 'no'}>
								<summary class="small">Read the prompt</summary>
								<div class="prompt"><pre {@attach fades}>{prompt}</pre></div>
							</details>

							{#if !open.mine}
								{#if mineTake}
									<p class="small">
										You said you’re on it{until(mineTake) ? `, ${until(mineTake)}` : ''}.
									</p>
									<div class="row">
										<button
											class="btn"
											data-kind="quiet"
											type="button"
											disabled={!!busy}
											onclick={() => letGo(mineTake)}
										>
											{busy === 'drop' ? 'Saving…' : 'I’m not on it after all'}
										</button>
									</div>
								{:else}
									<div class="row">
										<button class="btn" type="button" disabled={!!busy} onclick={() => onIt(open)}>
											{busy === 'take' ? 'Saving…' : 'I’m on it'}
										</button>
									</div>
									<p class="small muted">
										Lets the others know, for {TAKE_DAYS_DEFAULT === 1
											? 'a day'
											: count(TAKE_DAYS_DEFAULT, 'day')}. Others can still help.
									</p>
								{/if}
							{/if}

							<form class="turn-in" onsubmit={(e) => turnIn(e, open)}>
								<label class="label" for="rs-pull">Turn in your pull request</label>
								<input
									id="rs-pull"
									class="field"
									type="url"
									inputmode="url"
									placeholder="https://github.com/…/pull/…"
									maxlength="2048"
									bind:value={pull}
									required
								/>
								<label class="label" for="rs-note">A note (if you like)</label>
								<input id="rs-note" class="field" maxlength="300" bind:value={note} />
								<button class="btn" type="submit" disabled={!pull.trim() || !!busy}>
									{busy === 'deliver' ? 'Turning it in…' : 'Turn it in'}
								</button>
							</form>
						</section>
					{/if}

					{#if open.takes.length}
						<section class="part" aria-labelledby="rs-on-it">
							<h3 id="rs-on-it">On it</h3>
							<ul class="voices">
								{#each open.takes as take (take.uri)}
									<li>
										<PeekButton class="voice" did={take.repo} name={nameOf(take.repo)}>
											<Disc author={by(take.repo)} size={24} />
											<span class="who name">{nameOf(take.repo)}</span>
										</PeekButton>
										<span class="small muted">{until(take)}</span>
									</li>
								{/each}
							</ul>
						</section>
					{/if}

					<p class="small">
						<a href={resolve('/rainshare')}>Everything asked ({asks.length})</a>
					</p>
				</aside>
			{/if}
		</div>
	{:else}
		<div class="rainshare">
			<div class="lists">
				<p class="small muted lede">
					Only {groupName}’s members can see what’s asked here. It’s on
					<a href={groupPage(GROUP.handle)} rel="noopener">rainshare.dev</a> too, for members signed in
					there with their groups.
				</p>

				<div class="card suggest">
					<div>
						<h3>Something you’d like on this site?</h3>
						<p class="small muted">
							{forSite.length
								? `${count(forSite.length, 'suggestion')} for the site still open, marked “For this site” below.`
								: 'Nothing’s been suggested for the site yet.'}
							A suggestion goes to the site’s code on GitHub, and any member can point their agent at
							it.
						</p>
					</div>
					<button class="btn" type="button" onclick={suggest}>Suggest something</button>
				</div>

				{#each sections as section (section.status)}
					<section aria-labelledby="rs-list-{section.status}">
						<h3 id="rs-list-{section.status}">{section.name} ({section.asks.length})</h3>
						{#if section.asks.length}
							<ul class="list">
								{#each section.asks as ask, i (ask.id)}
									<li class="card" animate:moved={{ i }} in:fresh={{ parted: true }}>
										{@render entry(ask)}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="card empty">
								Nothing wanted right now. Ask for something you’d like made, or for a hand with
								something you’re stuck on.
							</p>
						{/if}
					</section>
				{/each}

				{#if finished.length}
					<details class="done">
						<summary><h3>Done or closed ({finished.length})</h3></summary>
						<ul class="list">
							{#each finished as ask (ask.id)}
								<li class="card">{@render entry(ask)}</li>
							{/each}
						</ul>
					</details>
				{/if}
			</div>

			<Compose
				bind:this={compose}
				title="Ask for help"
				action="Ask"
				note="Only {groupName}’s members will see it, here and on rainshare.dev."
			>
				{#if space}
					{#key space.did}
						<AskForm bind:this={askForm} {space} did={space.did} onasked={asked} />
					{/key}
				{/if}
			</Compose>
		</div>
	{/if}
</RoomShell>

<style>
	.rainshare {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.lists {
		display: grid;
		gap: 12px;
	}

	.lists section,
	.done {
		display: grid;
		gap: 10px;
	}

	.lede {
		margin: 0;
	}

	.list {
		display: grid;
		gap: 8px;
	}

	.list a,
	.list .entry {
		display: grid;
		gap: 6px;
		padding: 14px 18px;
		color: inherit;
		text-decoration: none;
		border-radius: inherit;
	}

	.list .card:has(a):hover {
		border-color: var(--room);
	}

	.t {
		font-size: 1.14rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}

	.where {
		overflow-wrap: anywhere;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
	}

	.pills {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.pill[data-site] {
		color: var(--text-primary);
		border-color: var(--room);
		border-style: dashed;
	}

	.suggest {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px 16px;
		padding: 14px 18px;
	}

	.suggest > div {
		display: grid;
		flex: 1 1 18em;
		gap: 4px;
	}

	.suggest h3 {
		margin: 0;
		font-size: 1.02rem;
	}

	.pill[data-status='open'] {
		border-color: var(--room);
	}

	.pill[data-status='done'] {
		color: var(--on-room);
		background: var(--room);
		border-color: var(--room);
	}

	.empty {
		padding: 14px 18px;
	}

	.done summary {
		cursor: pointer;
		list-style-position: inside;
	}

	.done summary h3 {
		display: inline;
	}

	.say {
		display: grid;
		gap: 12px;
		max-width: 560px;
		padding: 20px;
	}

	.gone {
		color: var(--danger);
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		margin-bottom: 12px;
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-primary);
		background: var(--danger-soft);
		border: 1px solid var(--danger-border);
		border-radius: var(--radius-control);
	}

	.form {
		display: grid;
		gap: 12px;
		padding: 18px;
	}

	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	.ask {
		display: grid;
		gap: 12px;
		max-width: calc(var(--cell) * 18);
	}

	.post {
		display: grid;
		gap: 10px;
		padding: 18px 20px;
	}

	.post[data-first] {
		border-color: var(--room);
	}

	.post h2 {
		font-size: 1.5rem;
		overflow-wrap: anywhere;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}

	/* The "…", at the far end of the line it is on. */
	.head :global(.by-more),
	.by :global(.by-more) {
		margin-left: auto;
	}

	.facts {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 4px 14px;
		margin: 0;
		font-size: 0.94rem;
	}

	.facts dt {
		font-weight: 600;
		color: var(--text-secondary);
	}

	.facts dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.flags {
		padding: 10px 14px;
		font-size: 0.94rem;
		background: var(--bg-secondary);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.flags[data-high] {
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}

	.flags ul {
		margin: 6px 0 0;
		padding-left: 1.2em;
		list-style: disc;
	}

	.spec {
		display: grid;
		gap: 10px;
		overflow-wrap: anywhere;
	}

	.spec :global(pre) {
		overflow-x: auto;
	}

	.spec :global(ul),
	.spec :global(ol) {
		padding-left: 1.4em;
	}

	.spec :global(ul) {
		list-style: disc;
	}

	.spec :global(ol) {
		list-style: decimal;
	}

	.text {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	h3 {
		margin-top: 8px;
	}

	.part {
		display: grid;
		gap: 10px;
		padding: 16px 18px;
	}

	.part h3 {
		margin: 0;
	}

	.turned {
		display: grid;
		gap: 14px;
	}

	.turned li {
		display: grid;
		gap: 6px;
		justify-items: start;
	}

	.out {
		overflow-wrap: anywhere;
	}

	/* The paper is on the box, so the words can fade inside it where there are more. */
	.prompt {
		margin: 8px 0 0.8rem;
		background: var(--bg-secondary);
		border-radius: var(--radius-control);
	}

	.prompt pre {
		max-height: 18em;
		margin: 0;
		padding: 10px;
		overflow: auto;
		font-size: 0.8rem;
		white-space: pre-wrap;
	}

	.turn-in {
		padding-top: 6px;
		border-top: 1px solid var(--border-subtle);
	}

	.turn-in .field {
		width: 100%;
	}

	.side {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		display: grid;
		gap: 12px;
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	.voices {
		display: grid;
		gap: 8px;
	}

	.voices li,
	.voices li :global(.voice) {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.voices li :global(.voice) {
		flex: 1;
	}

	.who {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* One column: what you can do about an ask comes after the ask and before the talk about it. */
	@container (max-width: 920px) {
		.rainshare[data-view='ask'] {
			grid-template-columns: minmax(0, 1fr);
			gap: 12px;
		}

		.ask {
			display: contents;
		}

		.ask > :global(*),
		.side {
			max-width: calc(var(--cell) * 18);
		}

		.side {
			order: 1;
			position: static;
			max-height: none;
			margin: 0 0 12px;
			padding: 0;
			overflow: visible;
		}

		.talk {
			order: 2;
		}
	}

	@media (max-width: 760px) {
		.rainshare {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
			/* Room for the button that asks, so it never sits on the last ask. */
			padding-bottom: 56px;
		}

		.rainshare[data-view='ask'] {
			gap: 12px;
			padding-bottom: 0;
		}

		.list a,
		.list .entry {
			padding: 14px 16px;
		}

		.post {
			padding: 16px;
		}

		.post h2 {
			font-size: 1.3rem;
		}
	}
</style>
