<script lang="ts">
	import { tick } from 'svelte';
	import { clock } from '#lib/data/clock.svelte.ts';
	import {
		fits,
		graphemes,
		STATUS_EMOJI,
		STATUS_MAX,
		STATUS_SPANS,
		statusText,
		untilOf
	} from '#lib/data/status.ts';
	import { timeAhead } from '#lib/data/text.ts';
	import EmojiPicker, { type EmojiTarget } from '#lib/talk/EmojiPicker.svelte';
	import { usedEmoji } from '#lib/talk/reacting.svelte.ts';
	import { settings } from './settings.svelte.ts';

	/**
	 * Your status: one emoji and up to 60 characters that the other members
	 * see beside you while you are around (src/lib/data/status.ts), and the
	 * way to set, change or clear it. It goes where who sees where you are
	 * goes (./PresenceChoice.svelte), and has a card of its own on Settings.
	 *
	 * Set, it says what it is and until when. Setting it opens a small form:
	 * the emoji (a press opens a picker, inside whatever this is in, so that
	 * stays open), the words, how many characters are left, and when to
	 * clear it, from 30 minutes to a week, at the end of today, or never.
	 * Nothing can be pressed until the tab knows what you chose last, as for
	 * hiding.
	 */
	let { heading = true }: { heading?: boolean } = $props();

	const id = $props.id();
	const status = $derived(settings.liveStatus);

	let editing = $state(false);
	let emoji = $state(STATUS_EMOJI);
	/** Whether the emoji was picked, rather than the one a status starts with: enough for a status on its own. */
	let picked = $state(false);
	let text = $state('');
	let span = $state('always');
	/** When the status being changed runs out, if it does: keeping that is the first choice. */
	let kept = $state<number | null>(null);
	let field = $state<HTMLInputElement>();
	let emojiButton = $state<HTMLButtonElement>();
	let open = $state<EmojiTarget | null>(null);

	const words = $derived(statusText(text));
	const count = $derived(graphemes(words));
	const over = $derived(!fits(words));
	const ready = $derived(!over && (words.length > 0 || picked));
	const until = $derived.by(() => {
		if (!status) return '';
		return status.until === null
			? 'Until you clear it'
			: `Until ${timeAhead(status.until, clock.now)}`;
	});

	function edit() {
		emoji = status?.emoji ?? STATUS_EMOJI;
		picked = !!status;
		text = status?.text ?? '';
		kept = status?.until ?? null;
		span = kept !== null ? 'keep' : 'always';
		editing = true;
		void tick().then(() => field?.focus());
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (!ready) return;
		const chosen = STATUS_SPANS.find((s) => s.id === span);
		const ends = span === 'keep' ? kept : chosen ? untilOf(chosen, Date.now()) : null;
		settings.setStatus({ emoji, text: words, until: ends });
		editing = false;
	}

	function pick() {
		if (!emojiButton) return;
		open = open ? null : { anchor: emojiButton, what: 'for your status' };
	}
</script>

<div class="status" role="group" aria-labelledby={heading ? `${id}-label` : undefined}>
	{#if heading}<p id="{id}-label" class="small muted">Your status</p>{/if}

	{#if editing}
		<form class="edit" onsubmit={save}>
			<div class="line">
				<button
					class="btn pick"
					type="button"
					aria-haspopup="dialog"
					aria-expanded={!!open}
					aria-label="Emoji: {emoji}. Pick another"
					title="Pick an emoji"
					bind:this={emojiButton}
					onclick={pick}
				>
					<span aria-hidden="true">{emoji}</span>
				</button>
				<label class="sr-only" for="{id}-text">What you’re up to</label>
				<input
					id="{id}-text"
					class="field"
					type="text"
					autocomplete="off"
					enterkeyhint="done"
					placeholder="What are you up to?"
					maxlength={600}
					aria-describedby="{id}-count"
					aria-invalid={over || undefined}
					bind:value={text}
					bind:this={field}
				/>
			</div>
			<p id="{id}-count" class="count mono" data-over={over || undefined}>
				{#if over}
					{count - STATUS_MAX} over
				{:else}
					{count}/{STATUS_MAX}
				{/if}
				<span class="sr-only">characters</span>
			</p>
			<div class="when">
				<label class="small muted" for="{id}-span">Clear it</label>
				<select id="{id}-span" class="field" bind:value={span}>
					{#if kept !== null}
						<option value="keep">As set ({timeAhead(kept, clock.now)})</option>
					{/if}
					{#each STATUS_SPANS as s (s.id)}
						<option value={s.id}>{s.name}</option>
					{/each}
				</select>
			</div>
			<div class="actions">
				<button class="btn" data-size="small" type="button" onclick={() => (editing = false)}>
					Cancel
				</button>
				<button class="btn" data-size="small" data-kind="primary" type="submit" disabled={!ready}>
					{status ? 'Save' : 'Set status'}
				</button>
			</div>
		</form>
		<EmojiPicker
			id="{id}-emoji"
			title="Pick an emoji"
			target={open}
			pressed={(e) => e === emoji}
			onpick={(e) => {
				emoji = e;
				picked = true;
				usedEmoji(e);
			}}
			onclose={() => (open = null)}
		/>
	{:else if status}
		<div class="now">
			<span class="emoji" aria-hidden="true">{status.emoji}</span>
			<p class="words">
				<span class="text">{status.text || status.emoji}</span>
				<span class="small muted">{until}</span>
			</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={!settings.known}
					onclick={edit}
				>
					Change
				</button>
				<button
					class="btn"
					data-size="small"
					data-kind="quiet"
					type="button"
					disabled={!settings.known}
					onclick={() => settings.setStatus(null)}
				>
					Clear
				</button>
			</div>
		</div>
		{#if settings.hidden}
			<p class="small muted">Nobody sees it while you hide where you are.</p>
		{/if}
	{:else}
		<button
			class="btn set"
			data-size="small"
			type="button"
			disabled={!settings.known}
			onclick={edit}
		>
			<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
				<path
					d="M15.2 9.6a6.2 6.2 0 1 1-4.8-6"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
				<path
					d="M7.4 11.6a3.2 3.2 0 0 0 5 0M7.6 8.2h.01M12.4 8.2h.01M15.5 2.5v4M13.5 4.5h4"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
			</svg>
			Set a status
		</button>
	{/if}
</div>

<style>
	.status {
		display: grid;
		gap: 8px;
	}

	/* Set: the emoji large, the words beside it, and when it clears under them. */
	.now {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 4px 10px;
		align-items: center;
	}

	.emoji {
		font-size: 1.5rem;
		line-height: 1;
	}

	.words {
		display: grid;
		min-width: 0;
	}

	.text {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.now .row {
		grid-column: 1 / -1;
		display: flex;
		gap: 4px;
		justify-content: flex-end;
	}

	.set {
		justify-self: start;
	}

	.edit {
		display: grid;
		gap: 8px;
	}

	.line {
		display: flex;
		gap: 6px;
	}

	.line .field {
		flex: 1;
		min-width: 0;
	}

	.pick {
		flex: none;
		width: 40px;
		padding: 0;
		font-size: 1.25rem;
	}

	.count {
		margin-top: -4px;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-align: right;
	}

	.count[data-over] {
		font-weight: 700;
		color: var(--danger);
	}

	.when {
		display: grid;
		gap: 4px;
	}

	.actions {
		display: flex;
		gap: 4px;
		justify-content: flex-end;
	}

	@media (max-width: 760px) {
		.pick {
			width: 44px;
		}
	}
</style>
