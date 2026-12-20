<script lang="ts">
	import { onMount } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import BusyButton from '#lib/ui/BusyButton.svelte';
	import { actions } from './actions.svelte.ts';
	import { graphemes, MAX_GRAPHEMES } from './richtext.ts';
	import type { PostView } from './types.ts';

	/**
	 * Writing a reply. It goes to the person's own Bluesky account, with
	 * links, @handles and #tags made live the way Bluesky's app makes them.
	 * A reply is a post, so when the sign-in doesn't allow posting, the box
	 * offers to allow it instead.
	 */
	let {
		parent,
		onsent,
		oncancel,
		focus = true
	}: {
		parent: PostView;
		onsent?: (reply: PostView) => void;
		oncancel?: () => void;
		focus?: boolean;
	} = $props();

	const uid = $props.id();
	let text = $state('');
	let field = $state<HTMLTextAreaElement>();

	const used = $derived(graphemes(text));
	const left = $derived(MAX_GRAPHEMES - used);
	const sending = $derived(actions.busy.has(`reply ${parent.uri}`));
	const to = $derived(parent.author.displayName?.trim() || `@${parent.author.handle}`);

	onMount(() => {
		if (focus) field?.focus({ preventScroll: true });
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		const reply = await actions.reply(parent, text);
		if (reply) {
			text = '';
			onsent?.(reply);
		}
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			field?.form?.requestSubmit();
		} else if (event.key === 'Escape' && !text) oncancel?.();
	}
</script>

{#if account.posting === 'no'}
	<div class="reply allow">
		<p class="small">
			A reply is a post, and this sign-in doesn’t allow posting to Bluesky. Your host asks you once,
			then you come back here.
		</p>
		<div class="row">
			{#if oncancel}
				<button class="btn" data-size="small" data-kind="quiet" type="button" onclick={oncancel}>
					Cancel
				</button>
			{/if}
			<button
				class="btn"
				data-size="small"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={() => account.allowPosting()}
			>
				{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
			</button>
		</div>
	</div>
{:else}
	<form class="reply" onsubmit={send}>
		<label class="sr-only" for="{uid}-text">Reply to {to}</label>
		<textarea
			id="{uid}-text"
			class="field"
			rows="3"
			placeholder="Reply to {to}"
			bind:this={field}
			bind:value={text}
			{onkeydown}
			disabled={sending}></textarea>
		<div class="row">
			<span class="as small muted">
				As {account.handle ? `@${account.handle}` : account.name}, on Bluesky
			</span>
			<span class="left mono" data-over={left < 0 || undefined} aria-live="polite">
				{left}
				<span class="sr-only">characters left</span>
			</span>
			{#if oncancel}
				<button class="btn" data-size="small" data-kind="quiet" type="button" onclick={oncancel}>
					Cancel
				</button>
			{/if}
			<BusyButton
				label="Reply"
				doing="Replying"
				busy={sending}
				data-size="small"
				data-kind="primary"
				type="submit"
				disabled={!text.trim() || left < 0}
			/>
		</div>
	</form>
{/if}

<style>
	.reply {
		display: grid;
		gap: 8px;
		margin-top: 10px;
	}

	textarea {
		min-height: 84px;
	}

	.allow p {
		margin: 0;
		color: var(--text-secondary);
	}

	.allow .row {
		justify-content: flex-end;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	.as {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.left {
		font-size: calc(0.82rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.left[data-over] {
		font-weight: 700;
		color: var(--danger);
	}
</style>
