<script lang="ts">
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Message } from '#lib/data/types.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	const room = roomById('chat')!;

	let draft = $state('');
	const here = $derived(presence.in('chat'));

	// Lines from one person within five minutes run together under one name.
	const GAP = 5 * 60_000;
	const lines = $derived(
		store.db.messages.map((message, i, all) => {
			const before: Message | undefined = all[i - 1];
			return {
				message,
				lead: !before || before.by.id !== message.by.id || message.at - before.at > GAP
			};
		})
	);

	function send(event?: SubmitEvent) {
		event?.preventDefault();
		if (store.say(draft)) draft = '';
	}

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

	// Keep the newest line in view whenever one arrives.
	function latest(node: HTMLElement) {
		void store.db.messages.length;
		node.scrollTop = node.scrollHeight;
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
			<ol class="lines" {@attach latest}>
				{#each lines as { message, lead } (message.id)}
					<li class="line" data-lead={lead || undefined}>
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
				{/each}
			</ol>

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
				{#each here as person (person.key)}
					<li>
						<Disc {person} size={26} />
						<span>{nameOf(person)}</span>
						{#if person.you}<span class="pill">you</span>{/if}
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

	.lines {
		display: flex;
		flex-direction: column;
		padding: 16px 20px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* The first line sits at the bottom of a short chat, as the latest always does. */
	.lines > :first-child {
		margin-top: auto;
	}

	.line {
		padding-left: 42px;
	}

	.line[data-lead] {
		display: grid;
		grid-template-columns: 30px minmax(0, 1fr);
		gap: 12px;
		padding: 14px 0 0;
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

	.who li span:nth-child(2) {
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
