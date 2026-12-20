<script lang="ts">
	import { nameOf, presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Message } from '#lib/data/types.ts';
	import { roomById } from '#lib/rooms.ts';
	import Byline from '#lib/ui/Byline.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import NameForm from '#lib/ui/NameForm.svelte';
	import RoomShell from '#lib/ui/RoomShell.svelte';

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

	// Keep the newest line in view whenever one arrives.
	function latest(node: HTMLElement) {
		void store.db.messages.length;
		node.scrollTop = node.scrollHeight;
	}
</script>

<RoomShell {room}>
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
							placeholder="Say something as {store.me.name}"
							bind:value={draft}
							{onkeydown}></textarea>
						<button class="btn" data-kind="primary" type="submit" disabled={!draft.trim()}>
							Send
						</button>
					</form>
					<p class="small muted">Enter sends. Shift and Enter starts a new line.</p>
				{:else}
					<NameForm label="Pick a name to join the chat" />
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
						{#if person.sample}<span class="pill">sample</span>{/if}
					</li>
				{/each}
			</ul>
			{#if store.mode === 'practice'}
				<p class="small muted">
					In practice the chat is saved in this browser, so it is only live between your own tabs.
					Open a second tab to see it move.
				</p>
			{:else}
				<p class="small muted">Members who have the site open, by where they last were.</p>
			{/if}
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
		/* What is left of the window under the header, the room's bar and the space round the card. */
		height: calc(100dvh - var(--header-h) - var(--cell) * 5);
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

		.log {
			height: calc(100dvh - var(--header-h) - var(--cell) * 3.5);
		}

		.who {
			display: none;
		}
	}
</style>
