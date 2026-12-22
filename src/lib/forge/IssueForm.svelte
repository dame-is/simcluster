<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import { BODY_MAX, TITLE_MAX } from './file.ts';
	import { filing } from './filing.svelte.ts';
	import { forge } from './forge.svelte.ts';
	import { forgeHref, githubAt, tangledAt } from './link.ts';
	import type { Kind } from './where.ts';

	/**
	 * The form for a new issue on the site's repository on Tangled
	 * (./filing.svelte.ts keeps it, ./file.ts files it). It is a problem or
	 * an idea, which only changes what the form asks for. Come from a file
	 * (`about`) or a page (`from`), the words start with a line saying so,
	 * which can be changed or taken out like anything else in them: what is
	 * in the fields is all that is sent.
	 *
	 * Anyone signed in with an atproto account can file one, as on Tangled.
	 * Signed out, the form says how to sign in, and where else to file it.
	 */
	let { kind, about, from }: { kind: Kind; about: string | null; from: string | null } = $props();

	const uid = $props.id();

	const start = $derived.by(() => {
		// A link to the file on Tangled, which the issue's markdown shows as its path.
		if (about) return `File: [${about}](${tangledAt(forge.ref).blob(about)})\n\n`;
		if (from && typeof location !== 'undefined') return `Page: ${location.origin}${from}\n\n`;
		return '';
	});

	const GUIDE: Record<Kind, { title: string; body: string; button: string }> = {
		problem: {
			title: 'What’s wrong, in a few words',
			body: 'What happened, and what you expected instead. Which page it was on, and whether that was on a phone or a computer, help whoever picks it up to see it for themselves.',
			button: 'File the problem'
		},
		idea: {
			title: 'What you’d like, in a few words',
			body: 'What you have in mind and what it would be for: a room, a game, a change to something already here.',
			button: 'File the idea'
		}
	};
	const guide = $derived(GUIDE[kind]);

	// Open the form, or open it again for a different kind, keeping anything written. What the
	// form holds is read inside, and mustn't make this run again as it changes.
	$effect(() => {
		const k = kind;
		const s = start;
		untrack(() => filing.open(k, s));
	});

	// Back from allowing it at their server: file what they were filing.
	$effect(() => {
		if (account.status === 'in' && account.session) untrack(() => void filing.resume());
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void filing.file();
	}
</script>

<section class="new" aria-labelledby="{uid}-title">
	<h3 id="{uid}-title" class="sr-only">
		{kind === 'idea' ? 'Suggest something' : 'Report a problem'}
	</h3>

	<div class="kinds" role="group" aria-label="What it is">
		<a
			class="btn"
			data-size="small"
			aria-current={kind === 'problem' ? 'page' : undefined}
			href={forgeHref({ view: 'new', kind: 'problem', about, from })}
			data-sveltekit-replacestate
			data-sveltekit-noscroll
		>
			A problem
		</a>
		<a
			class="btn"
			data-size="small"
			aria-current={kind === 'idea' ? 'page' : undefined}
			href={forgeHref({ view: 'new', kind: 'idea', about, from })}
			data-sveltekit-replacestate
			data-sveltekit-noscroll
		>
			An idea or a request
		</a>
	</div>

	{#if filing.status === 'filed' && filing.filed}
		<div class="card done" role="status">
			<p>
				<strong>Filed.</strong> It’s an issue on the site’s repository on Tangled now, under your account.
			</p>
			<div class="row">
				<a class="btn" data-size="small" href={forgeHref({ view: 'issue', key: filing.filed.key })}>
					See it here
				</a>
				<a
					class="btn"
					data-size="small"
					href={tangledAt(forge.ref).issue(filing.filed.key)}
					target="_blank"
					rel="noopener noreferrer"
				>
					On tangled.org
				</a>
				<button
					class="btn"
					data-kind="quiet"
					data-size="small"
					type="button"
					onclick={() => filing.open(kind, start)}
				>
					File another
				</button>
			</div>
		</div>
	{:else}
		<form class="card form" onsubmit={submit} novalidate>
			<label class="label" for="{uid}-t">Title</label>
			<input
				id="{uid}-t"
				class="field"
				type="text"
				autocomplete="off"
				maxlength={TITLE_MAX * 4}
				placeholder={guide.title}
				bind:value={filing.title}
				oninput={() => filing.save()}
				disabled={filing.status === 'filing'}
			/>

			<label class="label" for="{uid}-b">Details</label>
			<textarea
				id="{uid}-b"
				class="field"
				rows="9"
				maxlength={BODY_MAX * 4}
				placeholder={guide.body}
				bind:value={filing.body}
				oninput={() => filing.save()}
				disabled={filing.status === 'filing'}></textarea>
			<p class="small muted hint">
				Tangled reads it as markdown. A link to a page or a file here is a good way to point at
				something.
			</p>

			{#if account.status === 'in'}
				{#if filing.problem}
					<p class="small alert" role="alert">{filing.problem}</p>
				{/if}
				<div class="row">
					<button
						class="btn"
						data-kind="primary"
						type="submit"
						disabled={filing.status === 'filing' || account.busy}
					>
						{#if filing.status === 'filing'}
							Filing…
						{:else if account.filing === 'no'}
							Allow at {account.server ?? 'your server'}, then file it
						{:else}
							{guide.button}
						{/if}
					</button>
				</div>
				{#if account.filing === 'no'}
					<p class="small muted">
						The first time, your server asks you to let this site do two things for you: get a pass,
						good for a minute, that lets Tangled take the issue from your account, and put a small
						record in your account saying the issue is yours. Tangled’s own site asks for the same.
						You come back here and it is filed.
					</p>
				{/if}
				<p class="small muted">
					It goes on the site’s repository on Tangled as an issue under your account, where anyone
					can read it and answer it. What is in these two boxes is all that is sent.
				</p>
			{:else if account.status === 'out'}
				<div class="signin" data-signin>
					<SignIn
						line="Sign in with your Bluesky or Atmosphere handle to file it from here. What you’ve written stays in the form."
					/>
				</div>
			{:else}
				<p class="small muted">Checking whether you’re signed in…</p>
			{/if}
		</form>
	{/if}

	<div class="elsewhere small muted">
		<p>
			Rather file it somewhere else? Open
			<a href={tangledAt(forge.ref).newIssue} target="_blank" rel="noopener noreferrer">
				an issue on tangled.org
			</a>
			or
			<a href={githubAt(forge.ref).newIssue} target="_blank" rel="noopener noreferrer">
				one on GitHub
			</a>, signed in there.
		</p>
		{#if kind === 'idea'}
			<p>
				Want something made, or need a hand with something? Members can ask on the
				<a href={resolve('/rainshare?suggest')}>Rainshare board</a>, where another member may take
				it on with their agent.
			</p>
		{/if}
	</div>
</section>

<style>
	.new {
		display: grid;
		gap: 14px;
		min-width: 0;
		max-width: calc(var(--cell) * 18);
	}

	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.kinds .btn {
		text-decoration: none;
	}

	.form,
	.done {
		display: grid;
		gap: 10px;
		padding: 18px 20px;
	}

	.label {
		margin-top: 4px;
	}

	textarea {
		min-height: calc(var(--cell) * 5);
		resize: vertical;
	}

	.hint {
		margin-top: -4px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 6px;
	}

	.alert {
		color: var(--danger);
	}

	.signin {
		margin-top: 6px;
	}

	.elsewhere {
		display: grid;
		gap: 6px;
	}

	/* The one open, drawn as a pressed button is. */
	.kinds .btn[aria-current='page'] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}
</style>
