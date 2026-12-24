<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { REASONS, type ReasonType } from '#lib/atproto/moderation.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';

	/**
	 * The report form: why something should come to the moderators' notice. It
	 * opens over whatever room the thing is in (`moderation.report`), and the
	 * report goes from the member's own account to the group's host, which puts
	 * it in the back room's queue. On a screen too short for it, the form
	 * scrolls inside its box and fades where there is more
	 * (src/lib/ui/fades.ts).
	 *
	 * Once it is sent, the site has the moderators who asked told that there
	 * is a report (src/lib/push/push.svelte.ts). Where the member's sign-in
	 * doesn't allow that, the report is in the queue all the same, and they are
	 * offered the permission.
	 */

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	const open = kept(() => moderation.reporting);

	let reason = $state<ReasonType | ''>('');
	let rule = $state('');
	let words = $state('');
	let sending = $state(false);
	let problem = $state<string | null>(null);
	let sent = $state(false);

	const rules = $derived(group.face?.rules ?? []);
	/** "Breaks a rule" only where the group has written rules down. */
	const reasons = $derived(
		REASONS.filter((r) => !r.type.endsWith('#reasonViolation') || rules.length > 0)
	);
	const breaksRule = $derived(reason.endsWith('#reasonViolation'));
	const needsWords = $derived(reason.endsWith('#reasonOther'));
	const ready = $derived(!!reason && (!needsWords || !!words.trim()) && (!breaksRule || !!rule));

	$effect(() => {
		if (!dialog) return;
		if (moderation.reporting && !dialog.open) {
			reason = '';
			rule = '';
			words = '';
			problem = null;
			sending = false;
			sent = false;
			dialog.showModal();
		}
		if (!moderation.reporting && dialog.open) dialog.close();
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		const what = moderation.reporting;
		if (!what || !reason || !ready || sending) return;
		sending = true;
		problem = null;
		const cited = breaksRule ? rules.find((r) => r.title === rule) : undefined;
		// The rule goes by its record where the host gave one, and by its title in the words either way.
		const text = cited ? `Rule: ${cited.title}${words.trim() ? `\n\n${words.trim()}` : ''}` : words;
		const refused = await moderation.submitReport(what, reason, text, cited?.uri);
		// Closed meanwhile, and perhaps opened for something else: that form isn't this report's.
		if (moderation.reporting !== what) return;
		problem = refused;
		sending = false;
		if (!problem) sent = true;
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="report drop"
	aria-labelledby="{uid}-title"
	bind:this={dialog}
	onclose={() => (moderation.reporting = null)}
	onclick={(event) => {
		if (event.target === event.currentTarget) dialog?.close();
	}}
>
	{#if open.current}
		<!-- What scrolls, on a screen too short for the form: the box keeps its edge, and this fades (fades.ts). -->
		<div class="scroll" {@attach fades}>
			{#if sent}
				<h2 id="{uid}-title">Sent</h2>
				<p>Your report went to the group’s admins and moderators. Thank you for telling them.</p>
				{#if account.pushing === 'no' && push.untoldReport}
					<p class="small muted">
						They’ll see it the next time they look. The site can also notify them now, if you allow
						that at {account.server ?? 'your server'}.
					</p>
				{/if}
				<div class="row">
					{#if account.pushing === 'no' && push.untoldReport}
						<button
							class="btn"
							data-kind="quiet"
							type="button"
							disabled={account.busy}
							onclick={() => account.allowPushing()}
						>
							Notify them now
						</button>
					{/if}
					<button class="btn" data-kind="primary" type="button" onclick={() => dialog?.close()}>
						OK
					</button>
				</div>
			{:else}
				<form onsubmit={send}>
					<h2 id="{uid}-title">Report {open.current.what}</h2>
					{#if open.current.by}
						<p class="small muted">
							By {open.current.by}. It goes to the group’s admins and moderators, from your account.
						</p>
					{:else}
						<p class="small muted">
							It goes to the group’s admins and moderators, from your account.
						</p>
					{/if}

					<fieldset>
						<legend class="label">What’s wrong with it?</legend>
						{#each reasons as option (option.type)}
							<label class="reason">
								<input type="radio" name="{uid}-reason" value={option.type} bind:group={reason} />
								<span><b>{option.name}</b><span class="small muted">{option.line}</span></span>
							</label>
						{/each}
					</fieldset>

					{#if breaksRule}
						<div>
							<label class="label" for="{uid}-rule">Which rule?</label>
							<select id="{uid}-rule" class="field" bind:value={rule} required>
								<option value="" disabled>Pick one</option>
								{#each rules as r, i (i)}
									<option value={r.title}>{r.title}</option>
								{/each}
							</select>
						</div>
					{/if}

					<div>
						<label class="label" for="{uid}-words">
							{needsWords ? 'Say what' : 'Anything to add? (optional)'}
						</label>
						<textarea
							id="{uid}-words"
							class="field"
							rows="3"
							maxlength="2000"
							bind:value={words}
							required={needsWords}></textarea>
					</div>

					{#if problem}
						<p class="problem" role="alert">{problem}</p>
					{/if}

					<div class="row">
						<button class="btn" data-kind="quiet" type="button" onclick={() => dialog?.close()}>
							Cancel
						</button>
						<button class="btn" data-kind="primary" type="submit" disabled={!ready || sending}>
							{sending ? 'Sending…' : 'Send report'}
						</button>
					</div>
				</form>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.report {
		width: min(460px, calc(100vw - 2 * var(--dock-gap)));
		max-height: calc(100dvh - 2 * var(--dock-gap));
		padding: 0;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
	}

	.report[open] {
		display: flex;
		flex-direction: column;
	}

	.scroll {
		display: grid;
		gap: 12px;
		min-height: 0;
		padding: 16px 18px 18px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.report::backdrop {
		background: var(--veil);
	}

	/* A phone: a sheet from the top of the screen, clear of the keyboard, as the Feed's sign-in box is. */
	@media (max-width: 760px) {
		.report {
			position: fixed;
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			width: auto;
			max-width: none;
			max-height: calc(100dvh - var(--inset-top) - 2 * var(--dock-gap));
			margin: 0;
		}
	}

	form {
		display: grid;
		gap: 12px;
	}

	h2 {
		font-size: 1.14rem;
	}

	fieldset {
		display: grid;
		gap: 8px;
		min-width: 0;
		padding: 0;
		margin: 0;
		border: 0;
	}

	.reason {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
		gap: 8px;
		cursor: pointer;
	}

	.reason input {
		margin: 3px 0 0;
		accent-color: var(--room, var(--text-accent));
	}

	.reason > span {
		display: grid;
		gap: 1px;
	}

	textarea,
	select {
		width: 100%;
	}

	.problem {
		color: var(--danger);
	}

	.row {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
	}
</style>
