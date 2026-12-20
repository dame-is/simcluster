<script lang="ts">
	import { tick } from 'svelte';
	import { account, cleanHandle, FindError, type Found } from '#lib/atproto/account.svelte.ts';
	import { HOSTS } from '#lib/atproto/hosts.ts';
	import { suggest, type Suggestion } from '#lib/atproto/typeahead.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { profiles, shown, wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';

	/**
	 * Signing in, a step at a time. A handle first (with the accounts that
	 * match it, as it is typed). Then the site finds the account and the
	 * server that will sign them in, and asks "Is this you?" before sending
	 * them there to give their password, so they know where they are going.
	 * Someone without an account can make one at a host instead.
	 */
	let {
		line = 'Sign in with your Bluesky or Atmosphere handle to come in.',
		framed = true
	}: {
		/** What signing in is for, under the greeting. */
		line?: string;
		/** Whether it is a card of its own, or sits in one already. */
		framed?: boolean;
	} = $props();

	type Step = 'handle' | 'finding' | 'found' | 'create';

	const uid = $props.id();
	let step = $state<Step>('handle');
	let text = $state('');
	let problem = $state<string | null>(null);
	let found = $state<Found | null>(null);

	let options = $state<Suggestion[]>([]);
	let active = $state(-1);
	let listing = $state(false);

	let input = $state<HTMLInputElement>();
	let onward = $state<HTMLButtonElement>();
	let help = $state<HTMLDialogElement>();

	let timer: ReturnType<typeof setTimeout> | undefined;
	let asking: AbortController | undefined;

	/** Said once, when the box first shows. */
	const greeting = hello(new Date().getHours());

	function hello(hour: number) {
		if (hour >= 5 && hour < 12) return 'Good morning.';
		if (hour >= 12 && hour < 18) return 'Good afternoon.';
		return 'Good evening.';
	}

	const title = $derived(
		step === 'finding'
			? 'Finding you…'
			: step === 'found'
				? 'Is this you?'
				: step === 'create'
					? 'Where should it live?'
					: greeting
	);

	/** What signing in always asks for, as the help below lists it. */
	const NEEDED = [
		'Read and write in the group’s rooms and its Rainshare board, as you',
		'Keep your settings for this site in a private space in your account',
		'Join, confirm or leave groups for you, and see where you stand in them',
		'Send reports and appeals to a group’s moderators',
		'Like and repost on Bluesky from the Feed, and take either back',
		'Follow and block on Bluesky when you ask it to, undo either, and see who you know in common'
	];

	const profile = $derived(found ? shown(profiles.get(found.did)) : undefined);
	const foundName = $derived(
		profile?.displayName?.trim() || (found?.handle ?? `${found?.did.slice(0, 18)}…`)
	);
	const showList = $derived(listing && options.length > 0 && step === 'handle');

	function stopAsking() {
		clearTimeout(timer);
		asking?.abort();
		asking = undefined;
	}

	function oninput() {
		problem = null;
		stopAsking();
		const term = text;
		if (cleanHandle(term).length < 2) {
			options = [];
			listing = false;
			return;
		}
		timer = setTimeout(async () => {
			const ask = (asking = new AbortController());
			const got = await suggest(term, ask.signal);
			if (ask.signal.aborted) return;
			options = got;
			active = -1;
			listing = got.length > 0;
		}, 220);
	}

	function onkeydown(event: KeyboardEvent) {
		if (!showList) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const n = options.length;
			active = event.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
		} else if (event.key === 'Enter' && active >= 0) {
			event.preventDefault();
			choose(options[active]);
		} else if (event.key === 'Escape') {
			// Close the list, not the box it is in.
			event.preventDefault();
			event.stopPropagation();
			listing = false;
		}
	}

	function choose(option: Suggestion) {
		text = option.handle;
		void look();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void look();
	}

	function why(e: unknown, handle: string): string {
		const reason = e instanceof FindError ? e.reason : null;
		if (reason === 'missing')
			return `We couldn’t find @${handle}. Check the spelling, or try your full handle, like you.bsky.social.`;
		if (reason === 'offline')
			return 'We couldn’t look you up just now. Check your connection and try again.';
		if (reason === 'unsupported')
			return `We found @${handle}, but your host doesn’t offer this way of signing in yet.`;
		return 'Something went wrong looking you up. Try again in a moment.';
	}

	/** Find the account behind what was typed, and say where they will sign in. */
	async function look() {
		stopAsking();
		listing = false;
		options = [];
		const handle = cleanHandle(text);
		if (!handle) {
			problem = 'Enter your handle to sign in.';
			input?.focus();
			return;
		}
		if (!handle.startsWith('did:') && !handle.includes('.')) {
			problem = `We couldn’t find @${handle}. Try your full handle, like ${handle}.bsky.social.`;
			input?.focus();
			return;
		}
		problem = null;
		account.error = null;
		step = 'finding';
		try {
			const got = await account.find(handle);
			if (step !== 'finding') return;
			found = got;
			wantProfiles([got.did]);
			step = 'found';
			await tick();
			onward?.focus();
		} catch (e) {
			if (step !== 'finding') return;
			step = 'handle';
			problem = why(e, handle);
			await tick();
			input?.focus();
		}
	}

	async function back() {
		step = 'handle';
		found = null;
		account.error = null;
		await tick();
		input?.focus();
	}

	/**
	 * Whether to ask for posting to Bluesky as well. On unless they turned it
	 * off last time in this browser; they can still allow it later, the
	 * first time they post.
	 */
	const ASK_POSTING = 'simcluster:ask-posting';
	let posting = $state(readPosting());

	function readPosting() {
		try {
			return localStorage.getItem(ASK_POSTING) !== '0';
		} catch {
			return true;
		}
	}

	function onward_() {
		if (!found) return;
		try {
			localStorage.setItem(ASK_POSTING, posting ? '1' : '0');
		} catch {
			// Asked again next time, then.
		}
		void account.signIn(found.handle ?? found.did, { posting });
	}
</script>

{#snippet out()}
	<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.4"
		/>
	</svg>
{/snippet}

<div class="signin" data-signin data-framed={framed || undefined}>
	<div class="head">
		<h2 class="display" aria-live="polite">{account.mode ? title : 'Sign in'}</h2>
		<button
			class="info"
			type="button"
			aria-label="How signing in works"
			title="How signing in works"
			onclick={() => help?.showModal()}
		>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<circle cx="8" cy="8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.2" />
				<path d="M8 7.2v4" stroke="currentColor" stroke-width="1.4" />
				<circle cx="8" cy="5" r="0.9" fill="currentColor" />
			</svg>
		</button>
	</div>

	{#if !account.mode}
		{#if account.home}
			<p class="line">
				Signing in works on the site’s own address: <a href={account.home}>{account.home}</a>.
			</p>
		{:else}
			<p class="line">This copy of the site has no address to sign in at.</p>
		{/if}
	{:else if step === 'handle' || step === 'finding'}
		<p class="line">{line}</p>
		<form onsubmit={submit} novalidate>
			<label class="label" for="{uid}-handle">Your handle</label>
			<div class="combo">
				<span class="at mono" aria-hidden="true">@</span>
				<input
					id="{uid}-handle"
					class="field"
					bind:this={input}
					bind:value={text}
					{oninput}
					{onkeydown}
					onblur={() => (listing = false)}
					onfocus={() => (listing = options.length > 0)}
					role="combobox"
					aria-expanded={showList}
					aria-controls="{uid}-list"
					aria-autocomplete="list"
					aria-activedescendant={showList && active >= 0 ? `${uid}-opt-${active}` : undefined}
					aria-invalid={problem ? 'true' : undefined}
					aria-describedby={problem ? `${uid}-problem` : undefined}
					autocomplete="username"
					autocapitalize="none"
					spellcheck="false"
					inputmode="email"
					placeholder="you.bsky.social"
					disabled={step === 'finding'}
				/>
				<ul id="{uid}-list" class="list" role="listbox" aria-label="Accounts" hidden={!showList}>
					{#each options as option, i (option.did)}
						<!-- The input keeps focus: the list is worked from it, by arrow keys or a press. -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id="{uid}-opt-{i}"
							role="option"
							aria-selected={i === active}
							onmousedown={(event) => event.preventDefault()}
							onclick={() => choose(option)}
						>
							<Avatar
								did={option.did}
								name={option.name ?? option.handle}
								src={option.avatar}
								size={28}
							/>
							<span class="opt">
								<span class="opt-name">{option.name ?? option.handle}</span>
								<span class="opt-handle mono">@{option.handle}</span>
							</span>
						</li>
					{/each}
				</ul>
			</div>
			{#if problem}<p id="{uid}-problem" class="problem small" role="alert">{problem}</p>{/if}
			<button class="btn go" data-kind="primary" type="submit" disabled={step === 'finding'}>
				{step === 'finding' ? 'Finding you…' : 'Sign in'}
			</button>
		</form>
		<div class="foot">
			<button class="link" type="button" onclick={() => (step = 'create')}>Make an account</button>
		</div>
	{:else if step === 'found' && found}
		<div class="who">
			<Avatar did={found.did} name={foundName} src={profile?.avatar} size={44} />
			<span class="who-text">
				<strong>{foundName}</strong>
				{#if found.handle}<span class="mono muted">@{found.handle}</span>{/if}
			</span>
		</div>
		<fieldset class="perms" disabled={account.busy}>
			<legend class="perms-title">What you’re allowing</legend>
			<ul>
				{#each NEEDED as need (need)}
					<li>
						<label class="perm">
							<input type="checkbox" checked disabled />
							<span class="perm-text">{need}</span>
							<span class="perm-tag mono">Required</span>
						</label>
					</li>
				{/each}
				<li>
					<label class="perm" data-optional>
						<input type="checkbox" bind:checked={posting} aria-describedby="{uid}-posting" />
						<span class="perm-text">
							Post and reply on Bluesky for you, and edit or delete your posts
						</span>
					</label>
					<p id="{uid}-posting" class="perm-note small muted">
						{posting
							? 'Any of your posts, not only those written here.'
							: 'Left off, the site asks the first time you post or reply from it.'}
					</p>
				</li>
			</ul>
			<p class="small muted">{found.host} shows you this again before you agree.</p>
		</fieldset>
		<button
			class="btn go"
			data-kind="primary"
			type="button"
			bind:this={onward}
			disabled={account.busy}
			onclick={onward_}
		>
			{account.busy ? `Opening ${found.host}…` : `Continue at ${found.host}`}
			{@render out()}
		</button>
		{#if account.error}<p class="problem small" role="alert">{account.error}</p>{/if}
		<div class="foot">
			<button class="link" type="button" onclick={back}>Not you?</button>
			<span class="small muted">{SITE_NAME} never sees your password.</span>
		</div>
	{:else if step === 'create'}
		<p class="line">
			Your handle and posts live with a host you choose. You make the account on their page, then
			come straight back here.
		</p>
		<ul class="hosts">
			{#each HOSTS as host (host.url)}
				<li>
					<button
						class="host"
						type="button"
						disabled={account.busy}
						onclick={() => account.create(host.url)}
					>
						<span class="host-text">
							<span>
								<strong>{host.name}</strong>
								{#if host.note}<em class="muted">{`· ${host.note}`}</em>{/if}
							</span>
							<span class="mono muted host-addr">{new URL(host.url).host}</span>
						</span>
						{@render out()}
					</button>
				</li>
			{/each}
		</ul>
		{#if account.error}<p class="problem small" role="alert">{account.error}</p>{/if}
		<p class="small muted">Each host has its own sign-up steps, and may ask for a phone number.</p>
		<div class="foot">
			<button class="link" type="button" onclick={back}>I already have an account</button>
			<span class="small muted">You can move hosts later.</span>
		</div>
	{/if}
</div>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="help"
	bind:this={help}
	aria-labelledby="{uid}-help"
	onclick={(event) => {
		// A press on the backdrop closes it.
		if (event.target === help) help?.close();
	}}
>
	<div class="help-body">
		<div class="head">
			<h2 id="{uid}-help" class="display">How signing in works</h2>
			<button class="btn" data-size="small" data-kind="quiet" onclick={() => help?.close()}>
				Close
			</button>
		</div>
		<p>
			It works like signing in with Google: the same open standard, with your host in Google’s
			place.
		</p>
		<ol class="flow" aria-label="Who is involved">
			<li>
				<span class="node" aria-hidden="true">
					<svg viewBox="0 0 20 20" width="18" height="18">
						<circle cx="10" cy="7" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4" />
						<path
							d="M4 17c.8-3.2 3.2-5 6-5s5.2 1.8 6 5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
						/>
					</svg>
				</span>
				You
			</li>
			<li>
				<span class="node" aria-hidden="true">
					<svg viewBox="0 0 20 20" width="18" height="18">
						<path
							d="M3.5 9.5 10 4l6.5 5.5V16h-4.5v-4h-4v4H3.5z"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
						/>
					</svg>
				</span>
				Your host
			</li>
			<li>
				<span class="node" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="18" height="18">
						<rect
							x="2"
							y="2"
							width="20"
							height="20"
							rx="2"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
						/>
						<circle cx="8" cy="9" r="2.6" fill="var(--room-chat)" />
						<circle cx="16" cy="8" r="2" fill="var(--room-forum)" />
						<circle cx="13" cy="16" r="3" fill="var(--room-arcade)" />
					</svg>
				</span>
				{SITE_NAME}
			</li>
		</ol>
		<p class="small muted">
			Your password only goes to your host, on their own page. {SITE_NAME} gets a pass that you approve
			there.
		</p>
		<div class="lists">
			<div>
				<h3>{SITE_NAME} can</h3>
				<ul class="yes">
					<li>Read and write in the group’s rooms and its Rainshare board, as you</li>
					<li>
						Keep your settings for this site in a private space in your account, so your devices
						share them
					</li>
					<li>Like and repost on Bluesky from the Feed, and take back a like or repost</li>
					<li>Join, confirm or leave groups for you, and see where you stand in them</li>
					<li>Send reports and appeals to a group’s moderators</li>
					<li>Follow, unfollow, block and unblock accounts on Bluesky, when you ask it to</li>
					<li>Ask Bluesky which people you follow also follow someone</li>
					<li>
						Post and reply on Bluesky for you, and edit or delete your posts, if you allow it when
						you sign in or later
					</li>
					<li>
						Publish which app you open Bluesky links in, as a public record other apps can read, if
						you ask it to in Settings (your server asks you first)
					</li>
				</ul>
			</div>
			<div>
				<h3>It can’t</h3>
				<ul class="no">
					<li>See your password</li>
					<li>Mute anyone, change your Bluesky profile, or see your Bluesky settings</li>
					<li>Read your messages</li>
					<li>Change your email or handle</li>
					<li>Delete your account</li>
				</ul>
			</div>
		</div>
		<p class="small muted">
			The pass is kept in this browser, so you stay signed in, and signing out ends it. What you
			write stays in your own account, at your host.
		</p>
	</div>
</dialog>

<style>
	.signin {
		display: grid;
		gap: 12px;
	}

	.signin[data-framed] {
		padding: 20px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	h2 {
		font-size: 1.45rem;
		line-height: 1.15;
	}

	.info {
		display: grid;
		place-items: center;
		flex: none;
		width: 28px;
		height: 28px;
		padding: 0;
		color: var(--text-tertiary);
		background: none;
		border: 0;
		border-radius: 50%;
		cursor: pointer;
	}

	.info:hover {
		color: var(--text-primary);
		background: var(--bg-secondary);
	}

	.line {
		color: var(--text-secondary);
	}

	form {
		display: grid;
		gap: 8px;
	}

	.combo {
		position: relative;
	}

	.at {
		position: absolute;
		left: 12px;
		top: 50%;
		translate: 0 -50%;
		font-size: calc(1rem * var(--mono-scale));
		color: var(--text-tertiary);
		pointer-events: none;
	}

	.combo .field {
		padding-left: 28px;
	}

	.list {
		position: absolute;
		z-index: 5;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		display: grid;
		padding: 4px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.list[hidden] {
		display: none;
	}

	.list li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 6px 8px;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.list li:hover,
	.list li[aria-selected='true'] {
		background: var(--bg-tertiary);
	}

	.opt {
		display: grid;
		min-width: 0;
	}

	.opt-name {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.opt-handle {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.problem {
		color: var(--danger);
	}

	.go {
		width: 100%;
		min-height: 44px;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 12px;
	}

	.link {
		padding: 0;
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
	}

	.link:hover {
		text-decoration: underline;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px;
		background: var(--surface-subtle);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.who-text {
		display: grid;
		min-width: 0;
	}

	.who-text > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.who-text .mono {
		font-size: calc(0.9rem * var(--mono-scale));
	}

	/* What signing in asks for: the needed parts ticked and fixed, posting up to them. */
	.perms {
		display: grid;
		gap: 8px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.perms-title {
		margin-bottom: 4px;
		padding: 0;
		font-size: 0.9rem;
		font-weight: 600;
	}

	.perms ul {
		display: grid;
		gap: 2px;
	}

	.perm {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: start;
		gap: 10px;
		padding: 6px 0;
		font-size: 0.94rem;
		line-height: 1.35;
	}

	.perm input {
		width: 18px;
		height: 18px;
		margin: 1px 0 0;
		accent-color: var(--text-accent);
	}

	.perm[data-optional] {
		cursor: pointer;
	}

	.perm-tag {
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
		padding-top: 2px;
	}

	.perm-note {
		margin: -4px 0 0 28px;
	}

	.hosts {
		display: grid;
		gap: 6px;
	}

	.host {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		padding: 10px 12px;
		text-align: left;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.hosts li:first-child .host {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.host:hover {
		border-color: var(--border-strong);
	}

	.host:disabled {
		opacity: 0.5;
		cursor: progress;
	}

	.host svg {
		flex: none;
		color: var(--text-tertiary);
	}

	.host-text {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.host-text em {
		font-size: 0.86rem;
	}

	.host-addr {
		font-size: calc(0.84rem * var(--mono-scale));
	}

	/* How signing in works */

	.help {
		width: min(540px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	.help::backdrop {
		background: rgb(0 0 0 / 0.5);
		backdrop-filter: blur(2px);
	}

	.help-body {
		display: grid;
		gap: 16px;
		padding: 20px 22px 22px;
	}

	.flow {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		padding: 4px 8px;
	}

	.flow li {
		position: relative;
		flex: 1;
		display: grid;
		justify-items: center;
		gap: 6px;
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	/* The line from one to the next. */
	.flow li + li::before {
		content: '';
		position: absolute;
		top: 20px;
		right: calc(50% + 26px);
		width: calc(100% - 52px);
		border-top: 1px dashed var(--border-strong);
	}

	.node {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		color: var(--text-primary);
		background: var(--bg-secondary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.lists {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
		padding-block: 14px;
		border-block: 1px solid var(--border-subtle);
	}

	.lists h3 {
		margin-bottom: 8px;
		font-size: 0.9rem;
		color: var(--text-secondary);
	}

	.lists ul {
		display: grid;
		gap: 6px;
		font-size: 0.9rem;
	}

	.lists li {
		position: relative;
		padding-left: 20px;
	}

	.lists li::before {
		position: absolute;
		left: 2px;
		color: var(--text-tertiary);
	}

	.yes li::before {
		content: '✓';
		color: var(--status-live);
	}

	.no li::before {
		content: '×';
	}

	@media (max-width: 520px) {
		.lists {
			grid-template-columns: 1fr;
		}
	}
</style>
