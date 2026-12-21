<script lang="ts" module>
	import Tabs, { bones as tabBones } from './Tabs.svelte';

	export { bones };
</script>

<script lang="ts">
	import { count } from '#lib/data/text.ts';
	import Avatar from './Avatar.svelte';
	import { hostsOf, type Description, type Host } from './hosts.ts';
	import { answers, askAgain, askHosts } from './hosts.svelte.ts';
	import { longDate } from './load.ts';
	import type { Directory } from './members.ts';
	import PeekButton from './PeekButton.svelte';
	import { profiles, shown, unread, wantProfiles } from './profiles.svelte.ts';

	/**
	 * The servers the Directory's accounts are on, off Bluesky's own, and
	 * which of them take new accounts: Pat's question in the forum, "is there
	 * a way to see which servers are hosted by simcluster ppl?".
	 *
	 * Who is on which server comes from the graph file, as the rest of the
	 * Directory does. Whether a server takes new accounts is asked of it
	 * from this browser as the page opens (hosts.svelte.ts), and the servers
	 * fall into three lists as they answer: taking new accounts, not open
	 * for sign-ups, and no answer. The file knows who is on a server and not
	 * who runs it, so the page says only who is on it.
	 */
	let { directory }: { directory: Directory } = $props();

	const hosts = $derived(hostsOf(directory));
	const independent = $derived(hosts.reduce((n, host) => n + host.members.length, 0));

	$effect(() => {
		askHosts(hosts.map((host) => host.name));
		wantProfiles(hosts.flatMap((host) => host.members.map((member) => member.did)));
	});

	type Answered = { host: Host; description: Description };

	const lists = $derived.by(() => {
		const open: Answered[] = [];
		const shut: Answered[] = [];
		const silent: { host: Host; unsaid: boolean }[] = [];
		let asking = 0;
		for (const host of hosts) {
			const asked = answers.get(host.name);
			if (!asked || asked.state === 'asking') asking++;
			else if (asked.state === 'failed') silent.push({ host, unsaid: false });
			else if (asked.description.signup === 'open') open.push({ host, ...asked });
			else if (asked.description.signup === 'unsaid') silent.push({ host, unsaid: true });
			else shut.push({ host, ...asked });
		}
		return { open, shut, silent, asking };
	});

	const OR = new Intl.ListFormat('en-US', { type: 'disjunction' });
	/** The most handle endings a card lists before it says how many more there are. */
	const ENDINGS = 6;

	/** A server's handle endings, as words to print: ".a.example, .b.example or 3 more". */
	const endings = (domains: string[]) =>
		OR.formatToParts(
			domains.length > ENDINGS + 1
				? [...domains.slice(0, ENDINGS), `${domains.length - ENDINGS} more`]
				: domains
		);
	const accounts = (n: number) =>
		`${n.toLocaleString('en-US')} ${n === 1 ? 'account' : 'accounts'}`;

	function againAll() {
		for (const { host } of lists.silent) askAgain(host.name);
	}
</script>

{#snippet bones()}
	{@render tabBones()}
	<div class="lede">
		<i class="bone" style:--bone-w="min(100%, 52em)"></i>
		<i class="bone" style:--bone-w="min(100%, 40em)"></i>
	</div>
	<div class="open-list">
		{#each { length: 3 }, i (i)}
			<div class="host card panel">
				<i class="bone" data-shape="block" style:--bone-h="160px"></i>
			</div>
		{/each}
	</div>
{/snippet}

<!-- Who from the Directory is on a server: their discs, and their handles where there are few. -->
{#snippet people(host: Host)}
	{const named = $derived(host.members.length <= 2)}
	<ul class="people" aria-label="From the directory">
		{#each host.members as member (member.did)}
			{const profile = $derived(shown(profiles.get(member.did)))}
			<!-- The handle Bluesky has now, where it has one: the file's can be out of date, or invalid. -->
			{const handle = $derived(profiles.get(member.did)?.handle || member.handle)}
			{const name = $derived(profile?.displayName || handle)}
			<li>
				<PeekButton class="person" did={member.did} {name}>
					<Avatar
						did={member.did}
						{name}
						src={profile?.avatar}
						size={28}
						pending={unread(member.did)}
					/>
					{#if named}
						<span class="handle">@{handle}</span>
					{:else}
						<span class="sr-only">{name}, @{handle}</span>
					{/if}
				</PeekButton>
			</li>
		{/each}
	</ul>
{/snippet}

<!-- A server's name, as a link to it, and how many accounts it held in all. -->
{#snippet title(host: Host)}
	<a class="name mono" href="https://{host.name}/" rel="noopener noreferrer">{host.name}</a>
	{#if host.total}
		<span class="total mono" title="On {longDate(directory.gathered)}">
			{accounts(host.total)} in all
		</span>
	{/if}
{/snippet}

<Tabs accounts={directory.members.length} hosts={hosts.length} />

<p class="lede">
	{count(independent, 'account')} of the {directory.members.length} in the Directory were on servers other
	than Bluesky’s own when the list was read on {longDate(directory.gathered)}, across {count(
		hosts.length,
		'server'
	)}. Each server is asked, from your browser, whether it takes new accounts. The list knows who is
	on a server, not who runs it.
</p>

<p class="status mono" role="status">
	{#if lists.asking}
		Asking the servers… {hosts.length - lists.asking} of {hosts.length} have answered
	{:else}
		All {hosts.length} servers asked just now
	{/if}
</p>

<section aria-labelledby="open-title">
	<h2 id="open-title">Taking new accounts <span class="n mono">{lists.open.length}</span></h2>
	<p class="about">
		They say anyone can make an account on them, with no invite code. When you sign up in the
		Bluesky app, its first step lets you change the hosting provider to one of these.
	</p>
	{#if lists.open.length}
		<ul class="open-list">
			{#each lists.open as { host, description } (host.name)}
				<li class="host card panel">
					<div class="head">{@render title(host)}</div>
					<dl class="facts">
						<div>
							<dt>Handles</dt>
							<dd>
								{#each endings(description.domains) as part, i (i)}{#if part.type === 'element' && part.value.startsWith('.')}<span
											class="mono"
										>
											{part.value}
										</span>{:else}{part.value}{/if}{/each}
							</dd>
						</div>
						{#if description.phone}
							<div>
								<dt>Asks for</dt>
								<dd>A phone number, to sign up</dd>
							</div>
						{/if}
						{#if description.terms || description.privacy}
							<div>
								<dt>Its rules</dt>
								<dd class="rules">
									{#if description.terms}
										<a href={description.terms} rel="noopener noreferrer">Terms</a>
									{/if}
									{#if description.privacy}
										<a href={description.privacy} rel="noopener noreferrer">Privacy</a>
									{/if}
								</dd>
							</div>
						{/if}
					</dl>
					<div class="here">
						<span class="small muted">From the directory: {host.members.length}</span>
						{@render people(host)}
					</div>
				</li>
			{/each}
		</ul>
	{:else if lists.asking}
		<p class="none">None has said so yet.</p>
	{:else}
		<p class="none">None of them, as they answered just now.</p>
	{/if}
</section>

{#if lists.shut.length}
	<section aria-labelledby="shut-title">
		<h2 id="shut-title">Not open for sign-ups <span class="n mono">{lists.shut.length}</span></h2>
		<p class="about">
			These need an invite code, or offer no handles to sign up with. Whoever runs one can say
			whether there is room.
		</p>
		<ul class="rows">
			{#each lists.shut as { host, description } (host.name)}
				<li class="row">
					<div class="head">{@render title(host)}</div>
					<span class="why small">
						{description.signup === 'invite' ? 'Invite code needed' : 'No handles offered'}
					</span>
					{@render people(host)}
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if lists.silent.length}
	<section aria-labelledby="silent-title">
		<div class="title-row">
			<h2 id="silent-title">No answer <span class="n mono">{lists.silent.length}</span></h2>
			<button class="btn" data-size="small" type="button" onclick={againAll}>Ask again</button>
		</div>
		<p class="about">
			These didn’t answer in time, or answered without saying whether they need an invite.
		</p>
		<ul class="rows">
			{#each lists.silent as { host, unsaid } (host.name)}
				{const asking = $derived(answers.get(host.name)?.state === 'asking')}
				<li class="row">
					<div class="head">{@render title(host)}</div>
					<span class="why small">
						{asking ? 'Asking again…' : unsaid ? 'Doesn’t say' : 'No answer'}
					</span>
					{@render people(host)}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.lede {
		display: grid;
		gap: 6px;
		max-width: 68ch;
		margin-top: var(--u);
		color: var(--text-secondary);
	}

	.status {
		display: flex;
		align-items: center;
		min-height: var(--cell);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	section {
		margin-top: calc(var(--u) * 3);
	}

	h2 {
		display: flex;
		gap: 10px;
		align-items: baseline;
		font-size: 1.2rem;
	}

	.n {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.title-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
	}

	.about,
	.none {
		max-width: 68ch;
		margin-top: 4px;
		color: var(--text-secondary);
	}

	.open-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
		gap: calc(var(--u) * 2);
		margin-top: calc(var(--u) * 2);
		padding: 0;
		list-style: none;
	}

	.host {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		align-items: baseline;
		min-width: 0;
	}

	.name {
		font-weight: 700;
		color: var(--text-primary);
		overflow-wrap: anywhere;
		text-decoration: none;
	}

	.host .name {
		font-size: 1.05rem;
	}

	@media (hover: hover) {
		.name:hover {
			text-decoration: underline 1px;
			text-underline-offset: 3px;
		}
	}

	.total {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		white-space: nowrap;
	}

	.facts {
		display: grid;
		gap: 6px;
		margin: 0;
	}

	.facts div {
		display: grid;
		grid-template-columns: 6.5em 1fr;
		gap: 8px;
	}

	dt {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.rules {
		display: flex;
		gap: 12px;
	}

	.here {
		display: grid;
		gap: 6px;
		margin-top: auto;
	}

	.people {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: center;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.people :global(.person) {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		max-width: 100%;
		border-radius: 999px;
	}

	.handle {
		overflow: hidden;
		font-size: 0.9rem;
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* One line to a server: its name, why it isn't open, and who is on it. */
	.rows {
		margin: calc(var(--u) * 1.5) 0 0;
		padding: 0;
		list-style: none;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) 11em minmax(0, 1.4fr);
		gap: 6px 16px;
		align-items: center;
		min-height: var(--cell);
		padding-block: 6px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.why {
		color: var(--text-tertiary);
	}

	@media (max-width: 760px) {
		.row {
			grid-template-columns: 1fr auto;
			padding-block: 10px;
		}

		.row .people {
			grid-column: 1 / -1;
		}
	}
</style>
