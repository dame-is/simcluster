<script lang="ts">
	import { untrack } from 'svelte';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import Veiled from '#lib/blocks/Veiled.svelte';
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Message, Veil } from '#lib/data/types.ts';
	import { roomById } from '#lib/rooms.ts';
	import PresencePop from '#lib/settings/PresencePop.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { EASE, fold, PANEL, play, pop, still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * The chat: one log of lines, newest at the foot, and a box to say
	 * something in.
	 *
	 * A new line does not just appear. The log moves up by the line's height
	 * and the line comes in under it. Your own line shows at once, in grey
	 * while it is on its way to your server and in ink once it is saved; if
	 * your server refuses it, it is taken out of the log and its words go
	 * back into the box.
	 *
	 * Lines from someone hidden from you (src/lib/blocks) are a stub, and a
	 * run of them one stub: "2 messages hidden because of a block", the same
	 * whoever blocked whom, or "from someone you mute", with Show.
	 *
	 * The log keeps to its foot only while you are there. Scrolled up to read
	 * back, new lines do not pull you down: a tag over the foot counts them,
	 * and takes you there when it is pressed.
	 */

	const room = roomById('chat')!;

	let draft = $state('');
	let field = $state<HTMLTextAreaElement>();
	const here = $derived(presence.in('chat'));

	type Line =
		| { kind: 'said'; key: string; message: Message; lead: boolean }
		| { kind: 'veil'; key: string; veil: Veil; ids: string[]; by: Set<string> };

	// Lines from one person within five minutes run together under one name. Lines from someone
	// hidden run together as one stub, whoever wrote them, and the line after a stub starts afresh.
	const GAP = 5 * 60_000;
	const lines = $derived.by(() => {
		const out: Line[] = [];
		let before: Message | undefined;
		for (const message of store.db.messages) {
			const veil = hidden.veilOf(message);
			if (veil) {
				const last = out.at(-1);
				if (last?.kind === 'veil' && last.veil === veil) {
					last.ids.push(message.id);
					last.by.add(message.by.id);
				} else {
					out.push({
						kind: 'veil',
						key: `veil ${message.id}`,
						veil,
						ids: [message.id],
						by: new Set([message.by.id])
					});
				}
				before = undefined;
				continue;
			}
			out.push({
				kind: 'said',
				key: message.id,
				message,
				lead: !before || before.by.id !== message.by.id || message.at - before.at > GAP
			});
			before = message;
		}
		return out;
	});

	function send(event?: SubmitEvent) {
		event?.preventDefault();
		if (store.say(draft)) draft = '';
	}

	// A line the member's server refused: its words go back into the box, ahead of anything typed since.
	$effect(() => {
		if (!store.shared?.refused) return;
		untrack(() => {
			const text = store.shared?.takeRefused();
			if (!text) return;
			draft = draft.trim() ? `${text}\n${draft}` : text;
			// The box's edge shows, for a moment, that something came back.
			play(field, [{ borderColor: 'var(--danger)' }, {}], { duration: 900, easing: EASE.soft });
		});
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			send();
		}
	}

	// The bones of a chat: for each speaker a name's width in pixels, then how much of the line each thing said fills.
	const SAID = [
		[92, 58],
		[64, 34, 72],
		[118, 46],
		[76, 82, 40],
		[92, 28]
	];

	/** The log, as a window onto its lines. */
	let log = $state<HTMLElement>();
	/** Whether the reader is at the foot of the log, give or take a line. */
	let atFoot = true;
	/** How many lines have come in while the reader was further up. */
	let unread = $state(0);
	/** How many lines the log held, and how tall they stood, when it was last looked at. */
	let held = 0;
	let stood = 0;

	const footOf = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight;

	function onscroll() {
		if (!log) return;
		atFoot = footOf(log) < 24;
		if (atFoot) unread = 0;
	}

	function toFoot() {
		log?.scrollTo({ top: log.scrollHeight, behavior: still() ? 'auto' : 'smooth' });
	}

	/**
	 * Whenever lines arrive: at the foot, the log moves up to make room and
	 * the new lines come in under it; further up, they are only counted.
	 * Someone's own line always takes them to the foot.
	 */
	function follow(node: HTMLElement) {
		// Counted in lines as shown, so a message that joins a stub adds nothing.
		const shown = lines.length;
		const last = store.db.messages.at(-1);
		untrack(() => {
			const added = shown - held;
			const first = held === 0;
			const mine = !!last && last.by.id === store.me?.id && store.sending(last.id);
			held = shown;
			if (added > 0 && !first && !atFoot && !mine) {
				unread += added;
			} else if (atFoot || mine || first) {
				node.scrollTop = node.scrollHeight;
				atFoot = true;
				unread = 0;
				if (added > 0 && !first) arrive(node, added, mine);
			}
			stood = node.scrollHeight;
		});
	}

	/** The log goes up by what the new lines add, and they come in with it. */
	function arrive(node: HTMLElement, added: number, mine: boolean) {
		const run = node.firstElementChild;
		const up = Math.min(node.scrollHeight - stood, node.clientHeight);
		if (!run || up <= 0) return;
		const timing = { duration: PANEL, easing: EASE.move };
		play(run, [{ transform: `translateY(${up}px)` }, { transform: 'none' }], timing);
		// Someone else's line fades in a little way under its place. Your own comes up whole, out of the box's edge.
		if (mine) return;
		for (const line of [...run.children].slice(-added)) {
			play(
				line,
				[
					{ opacity: 0, transform: `translateY(${10 - up}px)` },
					{ opacity: 1, transform: 'none' }
				],
				timing
			);
		}
	}
</script>

<RoomShell {room}>
	{#snippet bones()}
		<div class="chat">
			<div class="card log">
				<div class="lines">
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
				<div class="compose">
					<i class="bone" data-shape="block"></i>
					<p class="small keys"><i class="bone" style:--bone-w="19em"></i></p>
				</div>
			</div>
			<div class="who">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h3><i class="bone" style:--bone-w="5.5em"></i></h3>
				<ul>
					{#each [54, 40, 62] as w (w)}
						<li>
							<i class="bone" data-shape="disc" style:--bone-s="26px"></i>
							<i class="bone" style:--bone-w="{w}%"></i>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}

	<div class="chat">
		<section class="card log" aria-label="Messages">
			<div class="window">
				<div class="lines" bind:this={log} {onscroll} {@attach follow} {@attach fades}>
					<ol class="run">
						{#each lines as line (line.key)}
							{#if line.kind === 'veil'}
								<li class="line veil">
									<Veiled veil={line.veil} what="message" ids={line.ids} people={line.by.size} />
								</li>
							{:else}
								{const { message, lead } = $derived(line)}
								<li
									class="line"
									data-lead={lead || undefined}
									data-sending={store.sending(message.id) || undefined}
								>
									{#if lead}
										<Disc author={message.by} size={30} />
										<div class="said">
											<Byline by={message.by} at={message.at} />
											<p>{message.text}</p>
										</div>
									{:else}
										<p class="said">{message.text}</p>
									{/if}
								</li>
							{/if}
						{/each}
					</ol>
				</div>
				{#if unread}
					<button class="pill unread" type="button" in:pop out:pop onclick={toFoot}>
						<Roll value={unread} /> new
						<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
							<path
								d="M8 3v9m-3.5-3.5L8 12l3.5-3.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.6"
							/>
						</svg>
						<span class="sr-only">. Go to the newest line</span>
					</button>
				{/if}
			</div>

			<div class="compose">
				{#if store.me}
					<form onsubmit={send}>
						<label class="sr-only" for="chat-draft">Message</label>
						<textarea
							id="chat-draft"
							class="field"
							rows="1"
							maxlength="2000"
							enterkeyhint="send"
							placeholder={display.phone ? 'Say something' : `Say something as ${store.me.name}`}
							bind:this={field}
							bind:value={draft}
							{onkeydown}></textarea>
						<button class="btn" data-kind="primary" type="submit" disabled={!draft.trim()}>
							Send
						</button>
					</form>
					<p class="small muted keys">Enter sends. Shift and Enter starts a new line.</p>
				{/if}
			</div>
		</section>

		<aside class="who" aria-label="Here now">
			<h3>Here now</h3>
			<ul>
				<!-- Someone who comes in opens their own row, and it closes behind someone who leaves, so
				     the rows under them and the note under the list move with it. Nobody changes places in
				     this list, so its rows are not moved about. -->
				{#each here as person (person.key)}
					<li in:fold out:fold>
						{#if person.you}
							<!-- Your own row opens who sees where you are. -->
							<PresencePop class="mine">
								<Disc {person} size={26} />
								<span class="name">{nameOf(person)}</span>
								<span class="pill">{person.hidden ? 'you, hidden' : 'you'}</span>
							</PresencePop>
						{:else}
							<Disc {person} size={26} />
							<span class="name">{nameOf(person)}</span>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="small muted">Members who have the site open, by where they last were.</p>
		</aside>
	</div>
</RoomShell>

<style>
	.chat {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 7);
		gap: var(--cell);
		align-items: start;
	}

	.log {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		/* What is left of the window under the site's bar, the room's name and the space round the card. */
		height: calc(100dvh - var(--bar-h) - var(--cell) * 5);
		min-height: calc(var(--cell) * 8);
		overflow: hidden;
	}

	/* The log's window: the lines scroll in it, and the tag for new ones sits over its foot. */
	.window {
		position: relative;
		display: grid;
		min-height: 0;
	}

	.lines {
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding: 16px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.unread {
		position: absolute;
		bottom: 10px;
		left: 50%;
		margin-left: -3.2em;
		padding: 6px 10px;
		color: var(--on-room);
		background: var(--room);
		border-color: var(--room);
		box-shadow: var(--shadow-pop);
		cursor: pointer;
	}

	/* The first line sits at the bottom of a short chat, as the latest always does. */
	.lines > :first-child {
		margin-top: auto;
	}

	.line {
		padding-left: 42px;
	}

	/* A stub where someone hidden wrote: in line with what people say, apart from it. */
	.line.veil {
		padding-top: 12px;
	}

	.line[data-lead] {
		display: grid;
		grid-template-columns: 30px minmax(0, 1fr);
		gap: 12px;
		padding: 14px 0 0;
	}

	/* Your own line is grey while it is on its way to your server, and turns to ink when it is saved. */
	.line {
		transition: color var(--motion-panel) var(--ease-soft);
	}

	.line[data-sending] {
		color: var(--text-tertiary);
	}

	.said,
	.said p {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.compose {
		display: grid;
		gap: 6px;
		padding: 14px 20px 16px;
		background: var(--surface-subtle);
		border-top: 1px solid var(--border-subtle);
	}

	form {
		display: flex;
		gap: 8px;
		align-items: end;
	}

	textarea {
		flex: 1;
		min-width: 0;
		max-height: 9em;
		field-sizing: content;
		resize: none;
	}

	.who {
		display: grid;
		gap: 12px;
	}

	.who ul {
		display: grid;
		gap: 8px;
	}

	.who li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}

	.who li :global(.mine) {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 10px;
		min-width: 0;
		margin: -4px;
		padding: 4px;
		border-radius: var(--radius-control);
	}

	.who li :global(.mine:hover) {
		background: var(--bg-secondary);
	}

	.who li .name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.chat {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		/* The card runs from under the room's name to just over the dock, with what is typed nearest the thumb. */
		.log {
			height: calc(100dvh - var(--chrome-h) - var(--cell) * 2.5);
			min-height: calc(var(--cell) * 6);
		}

		.lines {
			padding: 12px 14px;
		}

		.compose {
			padding: 10px;
		}

		/* A phone's keyboard has no Shift and Enter to explain. */
		.keys {
			display: none;
		}

		.who {
			display: none;
		}
	}
</style>
