<script lang="ts">
	import { untrack } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { COLIBRI } from '#lib/atproto/config.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { handleName, nameOf } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { sayVeiled } from '#lib/blocks/hidden.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { LinePicture } from '#lib/data/types.ts';
	import { snippet } from '#lib/notifications/notes.ts';
	import Viewer from '#lib/photos/Viewer.svelte';
	import { newAtFoot, type Mark } from '#lib/talk/channels.ts';
	import EmojiButton from '#lib/talk/EmojiButton.svelte';
	import EmojiPicker, { type EmojiTarget } from '#lib/talk/EmojiPicker.svelte';
	import { overBy } from '#lib/talk/length.ts';
	import MentionField from '#lib/talk/MentionField.svelte';
	import { people } from '#lib/talk/people.svelte.ts';
	import { usedEmoji } from '#lib/talk/reacting.svelte.ts';
	import { whoReacted } from '#lib/talk/reactions.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { fold, pop, still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { colibri, openAgain, writing } from './colibri.svelte.ts';
	import { gistOf, MESSAGE_BYTES, rowsOf, type ColibriLine } from './lines.ts';
	import Said from './Said.svelte';

	/**
	 * A channel of Colibri's in the Chat room, being tried out
	 * (docs/colibri.md): its messages, the newest at the foot, and a box to
	 * say something in. What is written here shows on Colibri, and what is
	 * written there shows here. It stands where one of the site's own
	 * channels does (src/lib/talk/Channel.svelte) and is laid out as they are,
	 * with less to it: no pins, calls, pictures of one's own or counts of what
	 * is new while it is not open.
	 *
	 * Its messages can be read only by people Colibri counts as in the Space
	 * the channel belongs to, whoever is in the group. Someone who isn't is
	 * told so, with the way to it on Colibri. The first time, a member's own
	 * server is asked to let the site into the channel, unless it is the
	 * group's.
	 */

	const uid = $props.id();

	// It opens for a member once their sign-in allows it.
	$effect(() => {
		const session = account.colibri === 'no' ? null : account.session;
		const member = group.isMember;
		untrack(() => void colibri.connect(session, member));
	});

	const space = $derived(colibri.space);
	const status = $derived(space?.showing ?? 'opening');
	const mustAllow = $derived(account.colibri === 'no');
	const talk = $derived(space?.talk ?? null);
	const lines = $derived(talk?.lines ?? []);
	const byId = $derived(new Map(lines.map((line) => [line.id, line])));
	const rows = $derived(rowsOf(lines, (line) => hidden.veilOf(line)));

	// Looked at more often for as long as it is on the screen.
	$effect(() => {
		const open = space;
		if (!open) return;
		untrack(() => open.watch(true));
		return () => open.watch(false);
	});

	/** What to call whoever wrote a message: their handle, or their name on the service it came from. */
	const who = (line: ColibriLine) => line.from?.name ?? handleName(line.repo);
	const domId = (id: string) => `colibri-${id.replace(/[^\w-]/g, '_')}`;

	/* ── Writing ── */

	let field = $state<HTMLTextAreaElement>();
	let box = $state<MentionField>();
	const canSend = $derived(
		!!writing.text.trim() && overBy(writing.text, MESSAGE_BYTES, MESSAGE_BYTES) <= 0
	);
	const answering = $derived(writing.replyTo ? (byId.get(writing.replyTo) ?? null) : null);
	/** Who to list first after @: whoever spoke last. */
	const first = $derived([
		...new Set(
			lines
				.slice(-40)
				.reverse()
				.map((line) => line.repo)
		)
	]);

	async function send(event?: SubmitEvent) {
		event?.preventDefault();
		if (!canSend || !space) return;
		const { text, replyTo } = writing;
		writing.forget();
		if (await space.say(text, replyTo, people.byHandle)) return;
		// Their server refused it: the words come back, ahead of anything typed since.
		writing.text = [text, writing.text].filter((part) => part.trim()).join('\n');
		writing.replyTo ??= replyTo;
	}

	function answer(id: string) {
		writing.replyTo = id;
		picked = null;
		field?.focus();
	}

	/* ── A line's tools ── */

	/** The line whose tools are up, where nothing can point: the one last pressed. */
	let picked = $state<string | null>(null);
	/** The member's own line they have asked to delete, until they say they mean it. */
	let deleting = $state<string | null>(null);
	/** What the emoji picker is open for: a line, and the button it was opened from. */
	let reacting = $state.raw<{ id: string; target: EmojiTarget } | null>(null);
	const reactingTo = $derived(reacting ? byId.get(reacting.id) : undefined);

	function pick(event: MouseEvent, id: string) {
		if (!matchMedia('(hover: none)').matches) return;
		if ((event.target as Element).closest('a, button')) return;
		picked = picked === id ? null : id;
	}

	const mineOn = (line: ColibriLine | undefined, emoji: string) =>
		!!line?.tallies.find((tally) => tally.emoji === emoji)?.mine.length;

	function react(line: ColibriLine | undefined, emoji: string) {
		if (!line || !space) return;
		if (!mineOn(line, emoji)) usedEmoji(emoji);
		void space.react(line, emoji);
	}

	/** Who put an emoji on, by name as far as there is one: not anyone hidden, nor anyone from another service. */
	const reacted = (by: readonly string[]) =>
		whoReacted(by, account.did, (did) =>
			did.startsWith('did:') && !hidden.why(did) ? nameOf(did) : null
		);

	/* ── Pictures, larger ── */

	let viewed = $state.raw<readonly LinePicture[]>([]);
	let looking = $state<number | null>(null);

	/* ── The log keeps to its foot while the reader is there ── */

	let log = $state<HTMLElement>();
	let atFoot = $state(true);
	/** How many rows have come in while the reader was further up. */
	let unread = $state(0);
	let foot: Mark | null = null;

	function onscroll() {
		if (!log) return;
		atFoot = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
		if (atFoot) unread = 0;
	}

	const toFoot = () =>
		log?.scrollTo({ top: log.scrollHeight, behavior: still() ? 'auto' : 'smooth' });

	/** As rows arrive: at the foot, the log moves to them; further up, they are counted. Their own takes the reader down. */
	function follow(node: HTMLElement) {
		const shown = rows;
		untrack(() => {
			const added = newAtFoot(shown, foot);
			const end = shown.at(-1);
			const mine = added > 0 && end?.kind === 'said' && end.line.sending;
			foot = end ? { key: end.key, at: end.at, id: end.id } : null;
			if (atFoot || mine) {
				node.scrollTop = node.scrollHeight;
				atFoot = true;
				unread = 0;
			} else unread += added;
		});
	}

	/** And stays there as its window gets shorter, or a picture in it comes in. */
	function keepFoot(node: HTMLElement) {
		const watch = new ResizeObserver(() => {
			if (atFoot) node.scrollTop = node.scrollHeight;
		});
		watch.observe(node);
		if (node.firstElementChild) watch.observe(node.firstElementChild);
		return () => watch.disconnect();
	}

	function goTo(id: string) {
		document
			.getElementById(domId(id))
			?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
	}

	// The bones: for each speaker a name's width in pixels, then how much of the line each thing said fills.
	const SAID = [
		[92, 58],
		[118, 34, 72],
		[64, 46],
		[92, 82, 40]
	];
</script>

<section class="channel" aria-label="Messages on Colibri">
	<div class="head">
		<i class="swatch" aria-hidden="true"></i>
		<h2 class="name">{talk?.name ?? 'Colibri'}</h2>
		<span class="small muted on">a trial</span>
		<a
			class="btn go"
			data-kind="quiet"
			data-size="small"
			href={COLIBRI?.page}
			target="_blank"
			rel="noopener noreferrer"
		>
			Open on Colibri
		</a>
	</div>

	{#if space?.error && status === 'live'}
		<p class="notice small" role="alert" in:fold out:fold>
			<span>{space.error}</span>
			<button class="btn" data-size="small" type="button" onclick={() => space.dismiss()}>
				Put away
			</button>
		</p>
	{/if}

	{#if mustAllow}
		<div class="say">
			<h3>Let the site into this channel</h3>
			<p>
				This channel is on Colibri, so your sign-in here doesn’t cover it. Your server will ask
				whether to let the site read it and write in it as you.
			</p>
			<p>
				<button
					class="btn"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.allowColibri()}
				>
					{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your server'}`}
				</button>
			</p>
			<p class="small muted">It covers this one channel, and nothing else of yours on Colibri.</p>
		</div>
	{:else if status === 'missing' || status === 'denied'}
		<div class="say">
			<h3>Colibri didn’t let you in</h3>
			<p>
				{#if space?.denied === 'app'}
					The channel is set not to be read from this site.
				{:else}
					The people who can read this channel are the ones in its Space on Colibri, which has its
					own members. Join it there, then try again. If you are in it already, the channel may have
					been deleted, or closed to your role.
				{/if}
			</p>
			<p>
				<button class="btn" type="button" onclick={() => openAgain(account.session)}>
					Try again
				</button>
				{#if space?.denied === 'sign-in' && account.colibri !== 'yes'}
					<button
						class="btn"
						type="button"
						disabled={account.busy}
						onclick={() => account.allowColibri()}
					>
						{account.busy ? 'Opening…' : 'Ask your server to allow it'}
					</button>
				{/if}
			</p>
		</div>
	{:else if status === 'error'}
		<div class="say">
			<p role="alert">{space?.error ?? 'The channel could not be read just now. Trying again.'}</p>
		</div>
	{:else if status === 'opening'}
		<div class="lines" aria-busy="true">
			<div class="run">
				<p class="sr-only" role="status">Opening the channel…</p>
				{#each SAID as [name, ...said], i (i)}
					<div class="line" data-lead>
						<i class="bone" data-shape="disc" style:--bone-s="30px"></i>
						<div>
							<i class="bone" style:--bone-w="{name}px"></i>
							{#each said as w, j (j)}
								<i class="bone" style:--bone-w="{w}%"></i>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{:else if space}
		<div class="window">
			<div
				class="lines"
				bind:this={log}
				{onscroll}
				{@attach follow}
				{@attach keepFoot}
				{@attach fades}
			>
				<ol class="run">
					{#if talk?.more}
						<li class="small muted older">Older messages are on Colibri.</li>
					{/if}
					{#each rows as row (row.key)}
						{#if row.kind === 'veil'}
							<li class="line veil">
								<Veiled veil={row.veil} what="message" ids={row.ids} people={row.by.size} />
							</li>
						{:else}
							{const { line, lead } = $derived(row)}
							<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (a press on a line, where nothing can point, brings up its tools; with keys, Tab reaches them) -->
							<li
								class="line"
								id={domId(line.id)}
								data-lead={lead || undefined}
								data-reply={line.parent ? true : undefined}
								data-sending={line.sending || undefined}
								data-picked={picked === line.id || undefined}
								onclick={(event) => pick(event, line.id)}
							>
								{#if line.parent}{@render answers(byId.get(line.parent))}{/if}
								{#if lead}<Disc author={line.by} size={30} peek={!line.from} />{/if}
								<div class="said">
									{#if lead && line.from}
										<span class="from">
											<strong>{line.from.name}</strong>
											<span class="muted">from {line.from.platform}</span>
											<time class="mono" datetime={new Date(line.at).toISOString()}>
												{timeAgo(line.at, clock.now)}
											</time>
										</span>
									{:else if lead}
										<Byline by={line.by} at={line.at} handle />
									{/if}
									<Said
										{line}
										pictures={space.pictures}
										onopen={(pictures) => {
											viewed = pictures;
											looking = 0;
										}}
									/>
									{#if line.tallies.length}
										<ul class="reactions" aria-label="Reactions to the message from {who(line)}">
											{#each line.tallies as tally (tally.emoji)}
												{const names = $derived(reacted(tally.by))}
												<li in:pop out:pop>
													<button
														class="tally"
														type="button"
														aria-pressed={tally.mine.length > 0}
														title="{names} reacted with {tally.emoji}"
														onclick={() => react(line, tally.emoji)}
													>
														<span aria-hidden="true">{tally.emoji}</span>
														<span class="mono" aria-hidden="true">
															<Roll value={tally.by.length} />
														</span>
														<span class="sr-only">{tally.emoji}, {names}</span>
													</button>
												</li>
											{/each}
										</ul>
									{/if}
								</div>
								{#if !line.sending}{@render tools(line)}{/if}
							</li>
						{/if}
					{/each}
				</ol>
				{#if !rows.length}
					<p class="empty small muted">Nothing has been said in this channel yet.</p>
				{/if}
			</div>
			{#if unread}
				<button class="pill unread" type="button" in:pop out:pop onclick={toFoot}>
					<Roll value={unread} /> new<span class="sr-only">. Go to the newest message</span>
				</button>
			{/if}
		</div>

		<div class="compose">
			{#if writing.replyTo}
				<div class="replying" in:fold out:fold>
					<span class="replying-what">
						{#if answering && !hidden.veilOf(answering)}
							Replying to <strong>{who(answering)}</strong>
							<span class="muted">{snippet(gistOf(answering), 140)}</span>
						{:else}
							Replying to a message that is not shown here
						{/if}
					</span>
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => {
							writing.replyTo = null;
							field?.focus();
						}}
					>
						Don’t reply
					</button>
				</div>
			{/if}
			<form onsubmit={send}>
				<label class="sr-only" for="{uid}-draft">Message</label>
				<MentionField
					id="{uid}-draft"
					rows={1}
					limit={MESSAGE_BYTES}
					limitBytes={MESSAGE_BYTES}
					enterSends
					enterkeyhint="send"
					{first}
					placeholder={display.phone ? 'Say something' : `Say something on Colibri`}
					oncancel={writing.replyTo ? () => (writing.replyTo = null) : undefined}
					bind:this={box}
					bind:field
					bind:value={writing.text}
				/>
				{#if !display.phone}
					<EmojiButton {field} onpick={(emoji) => box?.insert(emoji)} />
				{/if}
				<button class="btn" data-kind="primary" type="submit" disabled={!canSend}>Send</button>
			</form>
			<p class="small muted">
				What you write here goes to Colibri, and everyone in its Space there can read it.
			</p>
		</div>

		<EmojiPicker
			id="{uid}-react"
			title="React"
			target={reacting?.target ?? null}
			pressed={(emoji) => mineOn(reactingTo, emoji)}
			onpick={(emoji) => react(reactingTo, emoji)}
			onclose={() => (reacting = null)}
		/>
		<Viewer space={space.pictures} photos={viewed} label="Picture" bind:index={looking} />
	{/if}
</section>

<!-- Over a reply: whose message it answers and how that starts, as a way up to it. -->
{#snippet answers(to: ColibriLine | undefined)}
	{const veil = $derived(to ? hidden.veilOf(to) : null)}
	{#if to && !veil}
		<button class="answers" type="button" onclick={() => goTo(to.id)}>
			<span class="sr-only">In reply to</span>
			<span class="answers-who">{who(to)}</span>
			<span class="answers-says">{snippet(gistOf(to), 140)}</span>
			<span class="sr-only">. Go to the message</span>
		</button>
	{:else}
		<span class="answers">
			<span class="sr-only">In reply to:</span>
			<span class="answers-says">
				{veil ? sayVeiled(veil, 'message') : 'A message that is not shown here'}
			</span>
		</span>
	{/if}
{/snippet}

{#snippet tools(line: ColibriLine)}
	<div class="line-tools">
		{#if deleting === line.id}
			<span class="small ask">Delete it, here and on Colibri?</span>
			<button
				class="tool"
				type="button"
				onclick={() => {
					deleting = null;
					void space?.remove(line);
				}}
			>
				Delete
			</button>
			<button class="tool" type="button" onclick={() => (deleting = null)}>Keep</button>
		{:else}
			<button class="tool" type="button" onclick={() => answer(line.id)}>
				Reply<span class="sr-only"> to the message from {who(line)}</span>
			</button>
			<button
				class="tool"
				type="button"
				aria-haspopup="dialog"
				aria-expanded={reacting?.id === line.id}
				onclick={(event) =>
					(reacting = {
						id: line.id,
						target: { anchor: event.currentTarget, what: `the message from ${who(line)}` }
					})}
			>
				React<span class="sr-only"> to the message from {who(line)}</span>
			</button>
			{#if line.mine}
				<button class="tool" type="button" onclick={() => (deleting = line.id)}>
					Delete<span class="sr-only"> this message</span>
				</button>
			{/if}
		{/if}
	</div>
{/snippet}

<style>
	.channel {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		overflow: hidden;
	}

	.head {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 10px 6px 16px;
		border-bottom: 1px solid var(--border-subtle);
	}

	/* Hollow, where a room's own is filled: it is a channel, and not one of a room's. */
	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		border: 2px solid var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.name {
		min-width: 0;
		overflow: hidden;
		font-size: 1rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.on {
		white-space: nowrap;
	}

	.go {
		flex: none;
		margin-left: auto;
	}

	.notice {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 10px 8px 16px;
		border-bottom: 1px solid var(--border-subtle);
	}

	.say {
		display: grid;
		gap: 12px;
		max-width: 34em;
		padding: 20px;
	}

	.window {
		position: relative;
		display: grid;
		flex: 1 1 0;
		min-height: 0;
	}

	.lines {
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		min-height: 0;
		padding: 16px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* The first line sits at the bottom of a short chat, as the latest always does. */
	.lines > :first-child {
		margin-top: auto;
	}

	.older {
		padding-bottom: 8px;
		text-align: center;
	}

	.line {
		position: relative;
		padding: 0 16px 0 42px;
		transition: color var(--motion-panel) var(--ease-soft);
	}

	.line[data-lead] {
		display: grid;
		grid-template-columns: 30px minmax(0, 1fr);
		gap: 0 12px;
		padding: 14px 16px 0 0;
	}

	.line.veil {
		padding-top: 12px;
	}

	.line[data-sending] {
		color: var(--text-tertiary);
	}

	.said {
		min-width: 0;
	}

	.from {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}

	.from time {
		color: var(--text-tertiary);
	}

	.answers {
		display: flex;
		grid-column: 2;
		justify-self: start;
		gap: 6px;
		max-width: 100%;
		min-height: 22px;
		margin: 0 0 2px -6px;
		padding: 1px 6px;
		font: inherit;
		font-size: 0.82rem;
		line-height: 1.45;
		color: var(--text-secondary);
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	button.answers {
		cursor: pointer;
	}

	@media (hover: hover) {
		button.answers:hover {
			color: var(--text-primary);
			background: color-mix(in srgb, var(--room) 10%, transparent);
		}
	}

	.answers-who {
		flex: none;
		font-weight: 600;
	}

	.answers-says {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-tertiary);
	}

	.reactions {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 4px 0 2px;
	}

	.tally {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 26px;
		padding: 0 8px 0 6px;
		font: inherit;
		font-size: 0.84rem;
		font-weight: 600;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--bg-secondary);
		border: var(--edge) solid transparent;
		border-radius: 999px;
	}

	.tally:hover {
		border-color: var(--border-strong);
	}

	.tally[aria-pressed='true'] {
		color: var(--text-primary);
		background: color-mix(in srgb, var(--room) 16%, transparent);
		border-color: var(--room);
	}

	/* A line's tools float over its top right corner, as the site's own channels have them. */
	.line-tools {
		position: absolute;
		top: -12px;
		right: 8px;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 2px;
		max-width: 100%;
		padding: 2px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-pop);
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.line[data-lead] .line-tools {
		top: 2px;
	}

	.line:focus-within .line-tools,
	.line[data-picked] .line-tools,
	.line-tools:has([aria-expanded='true']) {
		opacity: 1;
		pointer-events: auto;
	}

	@media (hover: hover) {
		.line:hover .line-tools {
			opacity: 1;
			pointer-events: auto;
		}
	}

	.ask {
		padding-inline: 6px;
	}

	.tool {
		min-height: 24px;
		padding: 0 8px;
		font: inherit;
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.tool:hover,
	.tool:focus-visible {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	.unread {
		position: absolute;
		bottom: 10px;
		left: 50%;
		margin-left: -2.6em;
		padding: 6px 10px;
		color: var(--on-room);
		background: var(--room);
		border-color: var(--room);
		box-shadow: var(--shadow-pop);
		cursor: pointer;
	}

	.compose {
		display: grid;
		flex: none;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		padding: 14px 20px 16px;
		background: var(--surface-subtle);
		border-top: 1px solid var(--border-subtle);
	}

	.replying {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	.replying-what {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	form {
		display: flex;
		gap: 8px;
		align-items: end;
	}

	form > :global(.mention-field) {
		flex: 1;
		min-width: 0;
	}

	form :global(textarea) {
		max-height: calc(var(--most-lines, 6) * 1.45em + 8px + 2 * var(--edge));
		field-sizing: content;
		resize: none;
	}

	@media (max-width: 760px) {
		.lines {
			padding: 12px 14px;
		}

		.compose {
			padding: 10px;
		}

		.tally {
			min-height: 32px;
		}

		.tool {
			min-height: 36px;
			padding-inline: 12px;
		}

		form {
			--most-lines: 5;
		}
	}

	@media (max-width: 760px) and (max-height: 480px) {
		form {
			--most-lines: 3;
		}
	}
</style>
