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
	 * goes (./PresenceChoice.svelte), and has a card of its own on the
	 * Presence page under Settings (src/routes/settings/presence).
	 *
	 * It is one row drawn like a field, to keep the menus it sits in short:
	 * the emoji, the words and until when, or "Set a status" when there is
	 * none. Pressing the row opens a small form: the emoji (a press opens a
	 * picker, inside whatever this is in, so that stays open), the words with
	 * how many characters are left, and when to clear it, from 30 minutes to
	 * a week, at the end of today, or never. A cross at the end of the row
	 * clears it. Nothing can be pressed until the tab knows what you chose
	 * last, as for hiding. `named` false is for where a heading already says
	 * what it is (that page).
	 */
	let { named = true }: { named?: boolean } = $props();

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
	/** The row that opens the form, which takes the focus back when the form or the status goes. */
	let row = $state<HTMLButtonElement>();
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

	function back() {
		void tick().then(() => row?.focus());
	}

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
		back();
	}

	function cancel() {
		editing = false;
		back();
	}

	function clear() {
		settings.setStatus(null);
		back();
	}

	function pick() {
		if (!emojiButton) return;
		open = open ? null : { anchor: emojiButton, what: 'for your status' };
	}
</script>

<div class="status" role="group" aria-label={named ? 'Your status' : undefined}>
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
				<div class="words-field">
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
					<span id="{id}-count" class="count mono" data-over={over || undefined}>
						{#if over}
							{count - STATUS_MAX} over
						{:else}
							{count}/{STATUS_MAX}
						{/if}
						<span class="sr-only">characters</span>
					</span>
				</div>
			</div>
			<div class="foot">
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
					<button class="btn" data-size="small" type="button" onclick={cancel}>Cancel</button>
					<button class="btn" data-size="small" data-kind="primary" type="submit" disabled={!ready}>
						{status ? 'Save' : 'Set status'}
					</button>
				</div>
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
	{:else}
		<div class="box" data-empty={!status || undefined}>
			<button
				class="row"
				type="button"
				title={status ? 'Change your status' : undefined}
				disabled={!settings.known}
				bind:this={row}
				onclick={edit}
			>
				{#if status}
					<span class="emoji" aria-hidden="true">{status.emoji}</span>
					<span class="words">
						<span class="sr-only">Change your status:</span>
						<span class="text">{status.text || status.emoji}</span>
						<span class="until small muted">{until}</span>
					</span>
				{:else}
					<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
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
					<span>Set a status</span>
				{/if}
			</button>
			{#if status}
				<button
					class="btn clear"
					data-size="small"
					data-kind="quiet"
					type="button"
					aria-label="Clear your status"
					title="Clear your status"
					disabled={!settings.known}
					onclick={clear}
				>
					<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
						<path
							d="M6 6l12 12M18 6 6 18"
							fill="none"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linecap="round"
						/>
					</svg>
				</button>
			{/if}
		</div>
		{#if status && settings.hidden}
			<p class="small muted">Nobody sees it while you hide where you are.</p>
		{/if}
	{/if}
</div>

<style>
	.status {
		display: grid;
		gap: 6px;
	}

	/* Shown or empty: one row drawn like a field, with the cross that clears it inside its end. */
	.box {
		display: flex;
		align-items: center;
		min-height: 44px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.box:hover {
			border-color: var(--border-strong);
		}
	}

	.row {
		flex: 1;
		display: flex;
		gap: 10px;
		align-items: center;
		align-self: stretch;
		min-width: 0;
		padding: 5px 10px;
		font: inherit;
		color: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-radius: inherit;
		cursor: pointer;
	}

	.row:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.box[data-empty] .row {
		color: var(--text-secondary);
	}

	.emoji {
		flex: none;
		font-size: 1.25rem;
		line-height: 1;
	}

	.words {
		display: grid;
		min-width: 0;
		line-height: 1.3;
	}

	.text,
	.until {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.text {
		font-weight: 600;
	}

	.clear {
		flex: none;
		width: 32px;
		margin-right: 4px;
		padding: 0;
	}

	.edit {
		display: grid;
		gap: 8px;
	}

	.line {
		display: flex;
		gap: 6px;
	}

	.pick {
		flex: none;
		width: 40px;
		padding: 0;
		font-size: 1.25rem;
	}

	/* The count sits inside the end of the field, so it costs no line of its own. */
	.words-field {
		position: relative;
		flex: 1;
		min-width: 0;
	}

	.words-field .field {
		padding-right: 56px;
	}

	.count {
		position: absolute;
		inset: 0 10px 0 auto;
		display: flex;
		align-items: center;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
		pointer-events: none;
	}

	.count[data-over] {
		font-weight: 700;
		color: var(--danger);
	}

	/* When to clear it, and the buttons: one line where there is room, two in a narrow menu. */
	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	.when {
		flex: 1 1 200px;
		display: flex;
		gap: 8px;
		align-items: center;
		min-width: 0;
	}

	.when label {
		flex: none;
	}

	.when select {
		flex: 1;
		min-width: 0;
	}

	.actions {
		display: flex;
		flex: none;
		gap: 4px;
		margin-left: auto;
	}

	@media (max-width: 760px) {
		.box {
			min-height: 48px;
		}

		.clear {
			width: 40px;
		}

		.pick {
			width: 44px;
		}
	}
</style>
