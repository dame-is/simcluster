<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { GROUP } from '#lib/atproto/config.ts';
	import { REPO_URL, SITE_NAME } from '#lib/site.ts';
	import { fold } from '#lib/ui/motion.ts';
	import {
		askGroupPage,
		describeSubject,
		FAMILIES,
		kindOf,
		LEVELS,
		parseSubject,
		records,
		SIZES,
		specFromIssue,
		STAGES,
		subjectInfo,
		TESTS,
		whereText,
		type Subject
	} from './kit.js';
	import {
		freshDraft,
		seedInput,
		SITE_PLACES,
		SITE_REPO,
		type AskKind,
		type Owner
	} from './draft.ts';
	import { Finder, FORGE_NAMES, FORGES, type Issue, type Listing } from './finder.svelte.ts';
	import type { RainshareSpace } from './space.svelte.ts';

	/**
	 * Asking the group's members for something, in the Rainshare room: for
	 * this site (it goes to the site's own repository), for one of your
	 * projects (picked from the repos you have on Tangled, knotless and
	 * GitHub, or pasted), or an idea with nothing built yet. What it writes is
	 * the record rainshare.dev's form writes (./draft.ts has how a draft
	 * becomes one). The page passes in the board and is told the new ask's id.
	 */
	let {
		space,
		did,
		onasked
	}: {
		space: RainshareSpace;
		/** The member asking: their repos are looked for by it. */
		did: string;
		/** The new ask's id (`repo/rkey`), once their server has it. */
		onasked: (id: string) => void;
	} = $props();

	const uid = $props.id();
	// The form is drawn again for another member (the page keys it by DID), so this is theirs.
	const finder = untrack(() => new Finder(did));

	let draft = $state(freshDraft());
	let asking = $state(false);
	let askError = $state<string | null>(null);
	let titleField = $state<HTMLInputElement>();

	// The repos are looked for the first time a project is picked, not before.
	$effect(() => {
		if (draft.kind === 'project') untrack(() => finder.start());
	});

	/* ── Where a project is: one of your repos and an issue on it, or a link ── */

	let repoKey = $state('');
	let issueKey = $state('');
	let issues = $state<Listing<Issue>>({ state: 'idle' });
	let link = $state('');
	let linkInfo = $state<{ title: string; state: string | null } | null>(null);
	let lookup: ReturnType<typeof setTimeout> | undefined;

	const repo = $derived(finder.repos.find((r) => r.key === repoKey) ?? null);
	const issue = $derived(
		issues.state === 'ready' ? (issues.items.find((i) => i.key === issueKey) ?? null) : null
	);
	const pasted = $derived(link.trim() ? parseSubject(link.trim()) : null);
	const subject = $derived<Subject | null>(
		link.trim() ? pasted : (issue?.subject ?? repo?.subject ?? null)
	);
	const pointsAt = $derived(subject ? whereText({ subject }) : '');
	const stages = STAGES.filter(([key]) => key !== 'seed');

	// What was last put in the title and the words from an issue, so picking another issue
	// replaces them, and picking none takes them out, but never what the member wrote.
	let filled = { title: '', spec: '' };

	function prefill(info: { title: string; body: string }, href?: string | null) {
		if (info.title && (!draft.title.trim() || draft.title === filled.title)) {
			draft.title = filled.title = info.title.slice(0, 120);
		}
		if (info.body.trim() && (!draft.spec.trim() || draft.spec === filled.spec)) {
			draft.spec = filled.spec = specFromIssue(info.body, href);
		}
	}

	function unfill() {
		if (filled.title && draft.title === filled.title) draft.title = '';
		if (filled.spec && draft.spec === filled.spec) draft.spec = '';
		filled = { title: '', spec: '' };
	}

	async function pickRepo(key: string) {
		repoKey = key;
		issueKey = '';
		unfill();
		// A repo picked stands in for a pasted link.
		if (key) {
			link = '';
			linkInfo = null;
			clearTimeout(lookup);
		}
		const picked = finder.repos.find((r) => r.key === key);
		if (!picked) {
			issues = { state: 'idle' };
			return;
		}
		issues = { state: 'loading' };
		try {
			const items = await picked.issues();
			if (repoKey === key) issues = { state: 'ready', items };
		} catch (e) {
			console.warn('Rainshare issues', e);
			if (repoKey === key) issues = { state: 'failed' };
		}
	}

	async function pickIssue(key: string) {
		issueKey = key;
		const picked = issues.state === 'ready' ? issues.items.find((i) => i.key === key) : null;
		if (!picked) {
			unfill();
			return;
		}
		const href = describeSubject(picked.subject)?.href;
		prefill(picked, href);
		// knotless lists an issue without its words: they're asked for on their own.
		if (!picked.body) {
			const info = await subjectInfo(picked.subject);
			if (issueKey === key && info?.body) prefill({ title: picked.title, body: info.body }, href);
		}
	}

	function typedLink(value: string) {
		link = value;
		linkInfo = null;
		clearTimeout(lookup);
		if (value.trim() && (repoKey || issueKey)) {
			repoKey = issueKey = '';
			issues = { state: 'idle' };
			unfill();
		}
		const sub = value.trim() ? parseSubject(value.trim()) : null;
		if (!sub || !/Issue$/.test(kindOf(sub) ?? '')) return;
		// An issue's title and words, to start the ask from, once the typing stops.
		lookup = setTimeout(async () => {
			const info = await subjectInfo(sub);
			if (link !== value || !info) return;
			linkInfo = { title: info.title, state: info.state };
			prefill(info, describeSubject(sub)?.href);
		}, 350);
	}

	/* ── GitHub: whose repos to list ── */

	let showLogin = $state(false);
	let loginTyped = $state('');
	let loginBad = $state(false);

	function findGithub() {
		loginBad = !finder.setLogin(loginTyped);
		if (!loginBad) showLogin = false;
	}

	/** How each forge's looking went, in a few words: "Tangled 2 · knotless none · GitHub …". */
	const found = $derived(
		FORGES.flatMap((forge) => {
			const list = finder.lists[forge];
			const name = FORGE_NAMES[forge];
			if (list.state === 'loading') return [`${name} …`];
			if (list.state === 'failed') return [`${name} couldn’t be reached`];
			if (list.state === 'ready') return [`${name} ${list.items.length || 'none'}`];
			return [];
		}).join(' · ')
	);
	const looking = $derived(FORGES.some((forge) => finder.lists[forge].state === 'loading'));
	const unreached = $derived(FORGES.some((forge) => finder.lists[forge].state === 'failed'));

	/* ── The kind of ask, and the choices that go with it ── */

	const KINDS: readonly (readonly [AskKind, string, string])[] = [
		[
			'site',
			`Something for ${SITE_NAME}’s site`,
			'Added or changed here. It goes to the site’s code.'
		],
		['project', 'A project of yours', 'One of your repos, or an issue on one.'],
		['idea', 'An idea', 'Nothing’s been built yet.']
	];
	const OWNER_PICKS: readonly (readonly [Owner, string, string])[] = [
		['helper', 'Someone else can run with it', 'Whoever builds it keeps it, in their own repo.'],
		['requester', 'Start it for me', 'A helper sets up the repo and hands it over.']
	];

	function setKind(kind: AskKind) {
		draft.kind = kind;
		draft.parallel = kind === 'idea' && draft.owner === 'helper';
		askError = null;
	}

	function setOwner(owner: Owner) {
		draft.owner = owner;
		draft.parallel = owner === 'helper';
	}

	const givenAway = $derived(draft.kind === 'idea' && draft.owner === 'helper');
	const level = $derived(LEVELS.find(([key]) => key === draft.level));
	/** What "More options" is set to, on its fold. */
	const optionsSay = $derived(
		[
			!givenAway ? TESTS.find(([key]) => key === draft.tests)?.[1] : '',
			draft.families.length
				? `${draft.families.length} model famil${draft.families.length === 1 ? 'y' : 'ies'}`
				: '',
			draft.parallel ? 'several helpers' : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	const WORDS: Record<
		AskKind,
		{ title: string; titleHint: string; spec: string; specHint: string; go: string }
	> = {
		site: {
			title: 'What would you like added or changed?',
			titleHint: 'Let me pin a thread in the Forum',
			spec: 'What does done look like? (Markdown works)',
			specHint: 'Right now… It should… Please don’t…',
			go: 'Suggest it'
		},
		project: {
			title: 'What would you like done?',
			titleHint: 'Keep drafts out of the RSS feed',
			spec: 'What does done look like? (Markdown works)',
			specHint: 'Right now… It should… Please don’t…',
			go: 'Ask the members'
		},
		idea: {
			title: 'What’s the idea?',
			titleHint: 'A seating chart that shuffles itself',
			spec: 'What should it do? Plain words are fine.',
			specHint: 'A little tool that… It’s for… It should…',
			go: 'Ask the members'
		}
	};
	const words = $derived(WORDS[draft.kind]);

	/* ── Asking ── */

	function reset(kind: AskKind) {
		draft = freshDraft(kind);
		repoKey = issueKey = link = '';
		issues = { state: 'idle' };
		linkInfo = null;
		filled = { title: '', spec: '' };
	}

	async function ask(event: SubmitEvent) {
		event.preventDefault();
		if (asking) return;
		askError = null;
		if (draft.kind === 'project' && !subject) {
			askError = link.trim()
				? 'That link isn’t a repository or an issue Rainshare knows. Paste the repo’s or the issue’s address.'
				: 'Pick one of your repos, or paste a link to one.';
			return;
		}
		let record;
		try {
			record = records.seed(seedInput({ ...$state.snapshot(draft), subject }, GROUP.did));
		} catch (e) {
			askError = e instanceof Error ? e.message : String(e);
			return;
		}
		asking = true;
		const id = await space.write(record);
		asking = false;
		if (!id) {
			askError = space.error ?? 'That didn’t save. Try again in a moment.';
			space.dismiss();
			return;
		}
		reset(draft.kind);
		onasked(id);
	}

	/** Start a suggestion for the site: the kind picked, and the title to type in. */
	export async function suggest() {
		if (draft.kind !== 'site') setKind('site');
		await tick();
		titleField?.focus();
	}
</script>

<form onsubmit={ask}>
	<fieldset class="kinds">
		<legend class="label">What is it?</legend>
		{#each KINDS as [value, name, note] (value)}
			<label class="kind">
				<input
					type="radio"
					name="{uid}-kind"
					{value}
					checked={draft.kind === value}
					onchange={() => setKind(value)}
				/>
				<span><b>{name}</b><span class="small muted">{note}</span></span>
			</label>
		{/each}
	</fieldset>

	{#if draft.kind === 'site'}
		<div in:fold>
			<label class="label" for="{uid}-place">Which part of the site?</label>
			<select id="{uid}-place" class="field" bind:value={draft.place}>
				<option value="">The site as a whole</option>
				{#each SITE_PLACES as place (place.id)}
					<option value={place.id}>{place.name}</option>
				{/each}
			</select>
			<p class="small muted note">
				It points at <a href={REPO_URL} rel="noopener noreferrer">{SITE_REPO}</a> on GitHub, so
				whoever helps sends their pull request there.{draft.place
					? ' The part you picked is added to the end of what you write.'
					: ''}
			</p>
		</div>
	{:else if draft.kind === 'project'}
		<div class="where" in:fold>
			<div>
				<label class="label" for="{uid}-repo">Which of your repos?</label>
				{#if finder.repos.length}
					<select
						id="{uid}-repo"
						class="field"
						value={repoKey}
						onchange={(e) => pickRepo(e.currentTarget.value)}
					>
						<option value="">Choose one…</option>
						{#each FORGES as forge (forge)}
							{const list = $derived(finder.lists[forge])}
							{#if list.state === 'ready' && list.items.length}
								<optgroup label={FORGE_NAMES[forge]}>
									{#each list.items as r (r.key)}
										<option value={r.key}>{r.name}</option>
									{/each}
								</optgroup>
							{/if}
						{/each}
					</select>
				{:else}
					<p class="small muted" aria-live="polite">
						{looking
							? 'Looking for your repos…'
							: unreached
								? 'Your repos couldn’t be looked up just now. Paste a link below.'
								: 'No repos found. Paste a link below.'}
					</p>
				{/if}
				{#if found}<p class="small muted mono found" aria-live="polite">{found}</p>{/if}

				{#if finder.login && !showLogin}
					<p class="small muted">
						GitHub repos of <b>{finder.login}</b>{finder.loginFrom === 'rainshare'
							? ', from your Rainshare settings'
							: ''}.
						<button
							class="link"
							type="button"
							onclick={() => {
								loginTyped = finder.login ?? '';
								showLogin = true;
							}}
						>
							Change
						</button>
					</p>
				{:else if !showLogin}
					<button class="link small" type="button" onclick={() => (showLogin = true)}>
						{finder.lookingForLogin ? 'Looking for your GitHub…' : 'List my GitHub repos too'}
					</button>
				{/if}
				{#if showLogin}
					<div class="login" in:fold>
						<label class="label" for="{uid}-gh">Your GitHub username</label>
						<div class="inline">
							<input
								id="{uid}-gh"
								class="field"
								autocomplete="off"
								autocapitalize="off"
								spellcheck="false"
								maxlength="60"
								bind:value={loginTyped}
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										findGithub();
									}
								}}
							/>
							<button class="btn" type="button" disabled={!loginTyped.trim()} onclick={findGithub}>
								List them
							</button>
						</div>
						{#if loginBad}
							<p class="small bad">That can’t be a GitHub username.</p>
						{/if}
						<p class="small muted">
							Kept in this browser. Only your own public repos are listed; paste a link for one in
							an organization.
							{#if finder.login}
								<button
									class="link"
									type="button"
									onclick={() => {
										finder.forgetLogin();
										showLogin = false;
									}}
								>
									Don’t list GitHub
								</button>
							{/if}
						</p>
					</div>
				{/if}
			</div>

			{#if repo}
				<div in:fold>
					<label class="label" for="{uid}-issue">Which issue?</label>
					<select
						id="{uid}-issue"
						class="field"
						value={issueKey}
						disabled={issues.state === 'loading'}
						onchange={(e) => pickIssue(e.currentTarget.value)}
					>
						<option value="">None: the whole repo</option>
						{#if issues.state === 'ready'}
							{#each issues.items as i (i.key)}
								<option value={i.key}>{i.number ? `#${i.number} ` : ''}{i.title}</option>
							{/each}
						{/if}
					</select>
					<p class="small muted" aria-live="polite">
						{#if issues.state === 'loading'}
							Loading its open issues…
						{:else if issues.state === 'failed'}
							Couldn’t load its issues. It’ll point at the whole repo, or paste an issue’s link.
						{:else if issues.state === 'ready' && !issues.items.length}
							No open issues on it.
						{:else if issue}
							The title and what it says are started from the issue. Change anything you like.
						{:else}
							Pointing at an issue lets a helper’s agent read the whole conversation on it.
						{/if}
					</p>
				</div>
			{/if}

			<div>
				<label class="label" for="{uid}-link">Or paste a link to a repo or an issue</label>
				<input
					id="{uid}-link"
					class="field"
					type="url"
					inputmode="url"
					autocomplete="off"
					placeholder="https://github.com/you/repo/issues/12"
					maxlength="2048"
					value={link}
					oninput={(e) => typedLink(e.currentTarget.value)}
				/>
				{#if linkInfo?.title}
					<p class="small muted">
						Found it: {linkInfo.title}{linkInfo.state ? ` (${linkInfo.state})` : ''}
					</p>
				{/if}
			</div>

			{#if pointsAt}
				<p class="small points"><b>It points at</b> {pointsAt}</p>
			{/if}

			<div>
				<label class="label" for="{uid}-stage">How far along is it?</label>
				<select id="{uid}-stage" class="field" bind:value={draft.stage}>
					{#each stages as [key, label] (key)}
						<option value={key}>{label}</option>
					{/each}
				</select>
				<p class="small muted">{stages.find(([key]) => key === draft.stage)?.[2]}</p>
			</div>
		</div>
	{:else}
		<fieldset in:fold>
			<legend class="label">Whose will it be?</legend>
			{#each OWNER_PICKS as [value, name, note] (value)}
				<label class="kind">
					<input
						type="radio"
						name="{uid}-owner"
						{value}
						checked={draft.owner === value}
						onchange={() => setOwner(value)}
					/>
					<span><b>{name}</b><span class="small muted">{note}</span></span>
				</label>
			{/each}
		</fieldset>
	{/if}

	<div>
		<label class="label" for="{uid}-title">{words.title}</label>
		<input
			id="{uid}-title"
			class="field"
			maxlength="120"
			placeholder={words.titleHint}
			bind:value={draft.title}
			bind:this={titleField}
			required
		/>
	</div>
	<div>
		<label class="label" for="{uid}-spec">{words.spec}</label>
		<textarea
			id="{uid}-spec"
			class="field"
			rows="6"
			maxlength="10000"
			placeholder={words.specHint}
			bind:value={draft.spec}></textarea>
	</div>
	<div>
		<label class="label" for="{uid}-size">How big a job is it?</label>
		<select id="{uid}-size" class="field" bind:value={draft.size}>
			<option value="">Not sure</option>
			{#each SIZES as [key, label, long] (key)}
				<option value={key}>{label}{long ? ` (${long})` : ''}</option>
			{/each}
		</select>
	</div>

	<details class="advanced">
		<summary>
			<span>More options</span>
			{#if optionsSay}<span class="mono muted">{optionsSay}</span>{/if}
		</summary>
		<div class="advanced-body">
			{#if !givenAway}
				<fieldset>
					<legend class="label">Tests</legend>
					{#each TESTS as [key, label] (key)}
						<label class="choice">
							<input type="radio" name="{uid}-tests" value={key} bind:group={draft.tests} />
							{label}
						</label>
					{/each}
				</fieldset>
				<fieldset>
					<legend class="label">Which models would you prefer?</legend>
					<div class="families">
						{#each FAMILIES as [key, label] (key)}
							<label class="choice">
								<input type="checkbox" value={key} bind:group={draft.families} />
								{label}
							</label>
						{/each}
					</div>
					<label class="sr-only" for="{uid}-level">How capable</label>
					<select id="{uid}-level" class="field" bind:value={draft.level}>
						<option value="">Any level</option>
						{#each LEVELS as [key, label] (key)}
							<option value={key}>{label}</option>
						{/each}
					</select>
					<p class="small muted">
						{#if level}{level[1]}: {level[2]}.{/if}
						None ticked means any model. Helpers see it before they start.
					</p>
				</fieldset>
			{/if}
			<div>
				<label class="label" for="{uid}-tags">Tags (so the right person finds it)</label>
				<input
					id="{uid}-tags"
					class="field"
					autocomplete="off"
					placeholder="svelte, accessibility"
					bind:value={draft.tags}
				/>
			</div>
			<div>
				<label class="label" for="{uid}-notes">Anything else?</label>
				<input
					id="{uid}-notes"
					class="field"
					maxlength="1000"
					autocomplete="off"
					placeholder="No new dependencies, please."
					bind:value={draft.notes}
				/>
			</div>
			<div>
				<label class="label" for="{uid}-spec-url">Written up somewhere already? (a link)</label>
				<input
					id="{uid}-spec-url"
					class="field"
					type="url"
					inputmode="url"
					placeholder="https://…"
					maxlength="2048"
					bind:value={draft.specUrl}
				/>
			</div>
			<label class="choice">
				<input type="checkbox" bind:checked={draft.parallel} />
				More than one helper can try at once
			</label>
		</div>
	</details>

	{#if askError}<p class="notice" role="alert"><span>{askError}</span></p>{/if}
	<button class="btn" data-kind="primary" type="submit" disabled={!draft.title.trim() || asking}>
		{asking ? 'Asking…' : words.go}
	</button>
	<p class="small muted">
		Want more say over who helps and how?
		<a href={askGroupPage(GROUP.handle)} rel="noopener">Ask on rainshare.dev</a>.
	</p>
</form>

<style>
	form {
		display: grid;
		gap: 12px;
		justify-items: start;
	}

	form > div,
	fieldset,
	.where > div {
		width: 100%;
	}

	fieldset {
		display: grid;
		gap: 8px;
		justify-items: start;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0;
	}

	.where {
		display: grid;
		gap: 12px;
		width: 100%;
	}

	.where > div {
		display: grid;
		gap: 6px;
	}

	.kind {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: start;
		gap: 8px;
		cursor: pointer;
	}

	.kind input {
		margin: 3px 0 0;
		accent-color: var(--room);
	}

	.kind > span {
		display: grid;
		gap: 1px;
	}

	.choice {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 0.95rem;
		cursor: pointer;
	}

	.choice input {
		margin: 0;
		accent-color: var(--room);
	}

	.families {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
	}

	.note {
		margin-top: 6px;
	}

	.found {
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.points {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.inline {
		display: flex;
		gap: 6px;
	}

	.inline .field {
		flex: 1;
		min-width: 0;
	}

	.login {
		display: grid;
		gap: 6px;
		margin-top: 4px;
	}

	.link {
		justify-self: start;
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.link.small {
		font-size: 0.86rem;
	}

	.bad {
		color: var(--danger);
	}

	.notice {
		width: 100%;
		margin: 0;
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-primary);
		background: var(--danger-soft);
		border: 1px solid var(--danger-border);
		border-radius: var(--radius-control);
	}

	/* The less usual choices, folded away, with what they are set to on the fold (as the polls do). */
	.advanced {
		width: 100%;
		border-top: 1px solid var(--border-subtle);
		border-bottom: 1px solid var(--border-subtle);
	}

	.advanced summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		min-height: 44px;
		font-weight: 600;
		cursor: pointer;
		list-style: none;
	}

	.advanced summary::-webkit-details-marker {
		display: none;
	}

	.advanced summary > span:first-child::after {
		display: inline-block;
		margin-left: 6px;
		content: '+';
		color: var(--text-tertiary);
	}

	.advanced[open] summary > span:first-child::after {
		content: '−';
	}

	.advanced summary .mono {
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 500;
	}

	.advanced-body {
		display: grid;
		gap: 14px;
		padding: 4px 0 14px;
	}
</style>
