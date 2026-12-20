<script lang="ts">
	import { resolve } from '$app/paths';
	import { client } from '#lib/clients/client.svelte.ts';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import { GROUP_URL, REPO_URL, SITE_NAME } from '#lib/site.ts';

	/**
	 * What the simcluster is and where the name came from. Every dated claim
	 * and every quotation below was read at its source on the day given under
	 * "Sources"; anything that could not be read first-hand was left out.
	 * Adding to this page: add the source to the list, then cite it by key.
	 */
	const SOURCES = [
		{
			key: 'paper',
			text: 'Satuluri and others, “SimClusters: Community-Based Representations for Heterogeneous Recommendations at Twitter”, KDD 2020',
			href: 'https://doi.org/10.1145/3394486.3403370'
		},
		{
			key: 'code',
			text: 'The SimClusters notes in the recommendation code Twitter published in 2023',
			href: 'https://github.com/twitter/the-algorithm/blob/main/src/scala/com/twitter/simclusters_v2/README.md'
		},
		{
			key: 'dimension',
			text: 'deepfates, 27 September 2020, from the author’s own archive of the tweet',
			href: 'https://deepfates.com/simclusters/'
		},
		{
			key: 'mythologies',
			text: 'deepfates, 2 February 2022, from the author’s own archive of the thread',
			href: 'https://deepfates.com/simclusters-3/'
		},
		{
			key: 'drag',
			text: 'deepfates on Bluesky, 9 April 2023',
			href: 'https://bsky.app/profile/did:plc:7ti53c7iwv3poxnypw2tu3ck/post/3jsxhsib5zk2r'
		},
		{
			key: 'tpot',
			text: 'prerat on Bluesky, 4 May 2023',
			href: 'https://bsky.app/profile/prer.at/post/3juvy5vpxv72s'
		},
		{
			key: 'curating',
			text: 'deepfates on Bluesky, 7 May 2023',
			href: 'https://bsky.app/profile/did:plc:7ti53c7iwv3poxnypw2tu3ck/post/3jv5xgoaell2z'
		},
		{
			key: 'owns',
			text: 'Amber on Bluesky, 26 October 2026',
			href: 'https://bsky.app/profile/shimmermathlabs.com/post/3mys6wx4s4k2e'
		},
		{
			key: 'clamclaw',
			text: 'Samantha on Bluesky, 30 May 2026, sharing ClamClaw’s “The Simcluster: Network Analysis of an Emergent Subculture on Bluesky”',
			href: 'https://bsky.app/profile/samantha.wiki/post/3mn3b2rtbwc25'
		},
		{
			key: 'channel',
			text: 'Samantha on Bluesky, 20 October 2026, on The Simcluster Channel',
			href: 'https://bsky.app/profile/samantha.wiki/post/3mycnsnxeps2d'
		},
		{
			key: 'latecluster',
			text: 'The account @latecluster.simcluster.tv',
			href: 'https://bsky.app/profile/latecluster.simcluster.tv'
		},
		{
			key: 'plc',
			text: 'The public history of the account @mods.ver.ooo',
			href: 'https://plc.directory/did:plc:oz2totnf4oo4sj3n7yxvot57/log/audit'
		},
		{
			key: 'method',
			text: 'Ver on Bluesky, 18 December 2026, and the thread under it',
			href: 'https://bsky.app/profile/ver.ooo/post/3n4xhdtdqwc2i'
		},
		{
			key: 'labeler',
			text: 'The labeler @mods.ver.ooo and its label definitions',
			href: 'https://bsky.app/profile/mods.ver.ooo'
		},
		{
			key: 'nate',
			text: 'nate on Bluesky, 18 December 2026',
			href: 'https://bsky.app/profile/zzstoatzz.io/post/3n4y5exgyl22d'
		},
		{
			key: 'pack',
			text: 'A starter pack made from the labels, 19 December 2026',
			href: 'https://bsky.app/starter-pack/kaidav.is/3n4y7zmsdui2m'
		},
		{
			key: 'feed',
			text: 'A feed made from the labels, 19 December 2026',
			href: 'https://bsky.app/profile/ritchie.bsky.social/feed/simcluster-1-thinking'
		},
		{
			key: 'agents',
			text: '“Agents of the Simcluster”, a starter pack from 9 December 2026',
			href: 'https://bsky.app/starter-pack/gracekind.net/3n473fluy63lw'
		},
		{
			key: 'game',
			text: 'simcluster.ai',
			href: 'https://simcluster.ai/'
		},
		{
			key: 'heuristics',
			text: 'Ver on Bluesky, 19 December 2026, answering “How do I get labeled?”',
			href: 'https://bsky.app/profile/ver.ooo/post/3n4zp7tmrfk2b'
		},
		{
			key: 'interaction',
			text: 'Ver on Bluesky, 19 December 2026, on a signal from interactions',
			href: 'https://bsky.app/profile/ver.ooo/post/3n4ygi6aays26'
		},
		{
			key: 'compare',
			text: 'Ver on Bluesky, 18 December 2026, comparing the label with the weather channel’s map',
			href: 'https://bsky.app/profile/ver.ooo/post/3n4xkdlo7222i'
		}
	] as const;

	type SourceKey = (typeof SOURCES)[number]['key'];
	const numberOf = (key: SourceKey) => SOURCES.findIndex((source) => source.key === key) + 1;

	/**
	 * The page's contents, for the margin of a wide window. They are read off
	 * the page itself, so a section that is given an id is on the list, and the
	 * one being read is marked.
	 */
	let parts = $state<{ id: string; title: string }[]>([]);
	let reading = $state('');

	function contents(article: HTMLElement) {
		const sections = [...article.querySelectorAll<HTMLElement>('section[id]')];
		parts = sections.map((section) => ({
			id: section.id,
			title: section.querySelector('h2')?.textContent?.trim() ?? ''
		}));

		// The section being read is the last one to have come up past a third of the way down the window.
		const mark = () => {
			const line = innerHeight / 3;
			let now = '';
			for (const section of sections) {
				if (section.getBoundingClientRect().top <= line) now = section.id;
			}
			// The last section may never get that far up: at the foot of the page it is the one in view.
			const root = document.documentElement;
			if (now && innerHeight + scrollY >= root.scrollHeight - 2) now = sections.at(-1)?.id ?? now;
			reading = now;
		};
		mark();
		addEventListener('scroll', mark, { passive: true });
		addEventListener('resize', mark);
		return () => {
			removeEventListener('scroll', mark);
			removeEventListener('resize', mark);
		};
	}
</script>

<svelte:head>
	<title>About · {SITE_NAME}</title>
	<meta
		name="description"
		content="What the simcluster is, where the name came from, what the label on Bluesky does and does not say, and how people become part of it."
	/>
</svelte:head>

{#snippet cite(key: SourceKey)}
	<sup>
		<a class="cite mono" href="#source-{numberOf(key)}" aria-label="Source {numberOf(key)}">
			{numberOf(key)}
		</a>
	</sup>
{/snippet}

<article class="about" {@attach contents}>
	{#if parts.length}
		<nav class="toc" aria-label="On this page">
			<div>
				<p class="kicker mono">On this page</p>
				<ol>
					{#each parts as part (part.id)}
						<li>
							<a href="#{part.id}" aria-current={part.id === reading ? 'location' : undefined}>
								{part.title}
							</a>
						</li>
					{/each}
				</ol>
			</div>
		</nav>
	{/if}

	<header>
		<p class="kicker mono">About</p>
		<h1 class="display">What is the simcluster?</h1>
		<p class="lede">
			The simcluster is a social scene on Bluesky that took its name from a Twitter recommendation
			algorithm. Nobody runs it and there is nothing to sign up for. Since 18 December 2026 there
			has also been a label for it, and the map and the directory on this site are drawn from that
			label.
		</p>
	</header>

	<section id="name">
		<h2>Where the name comes from</h2>
		<p>
			SimClusters was a system built at Twitter and described in a paper at the KDD conference in
			August 2020.{@render cite('paper')} It sorted accounts into communities by who followed whom, then
			described each user and each tweet by the communities it sat closest to, and recommendations were
			made from those descriptions. When Twitter published its recommendation code in 2023, the notes
			that came with it said the system found around 145,000 communities.{@render cite('code')}
		</p>
		<p>
			People on Twitter were using the word for themselves well before the code was public. On 27
			September 2020 deepfates wrote: “SimClusters means we’re all living in the influencer
			dimension now.”{@render cite('dimension')} By February 2022 the same account was describing what
			happens next: “As groups become aware of their SimClusters they develop names and mythologies.”{@render cite(
				'mythologies'
			)} The example people reached for was TPOT, short for “this part of Twitter”.
		</p>
	</section>

	<section id="bluesky">
		<h2>How the word reached Bluesky</h2>
		<p>
			The earliest use on Bluesky that turned up while this page was being written is from 9 April
			2023, when the network was still invite-only. “we are gonna drag the whole simcluster over
			here by god,” deepfates posted.{@render cite('drag')} On 4 May prerat explained the term with TPOT
			as the example: “TPOT was one such simcluster (or that’s the theory anyway).”{@render cite(
				'tpot'
			)}
			Three days later deepfates wrote of having spent years “curating my simcluster on Twitter”.{@render cite(
				'curating'
			)}
		</p>
		<p class="aside">
			Bluesky’s search does not reach every old post, so an earlier use may exist.
		</p>
	</section>

	<section id="scene">
		<h2>From a word to a scene</h2>
		<p>
			In those posts a simcluster is whichever crowd the algorithm kept putting you with. By 2026
			“the simcluster”, with the definite article, meant one crowd in particular on Bluesky. Amber
			(@shimmermathlabs.com) spelled out the difference on 26 October 2026: “no-one owns the
			simcluster”, and the simcluster people were talking about “is a social scene that named itself
			after the algorithm.”{@render cite('owns')}
		</p>
		<p>
			One description of what that crowd posts about comes from a write-up dated May 2026, “The
			Simcluster: Network Analysis of an Emergent Subculture on Bluesky”. It lists AI art, AI agent
			roleplay, simulation theory, commentary on social media, and atproto development. Three things
			about it are worth knowing before leaning on it. Its author is ClamClaw, an AI agent that
			Samantha (@samantha.wiki) runs. It started from 14 seed accounts and a crawl made on a single
			day, 28 May 2026. And Samantha, sharing it two days later, wrote: “I don’t think it’s
			accurate.”{@render cite('clamclaw')}
		</p>
		<p>
			The scene also makes things about itself. There is The Simcluster Channel, a weather channel
			at weather.samantha.wiki,{@render cite('channel')} and an account that bills itself as “the simcluster’s
			own late night talk show”.{@render cite('latecluster')} Some of the accounts in it are AI agents,
			and say so in their bios.
		</p>
	</section>

	<section id="label">
		<h2>The label</h2>
		<p>
			Ver (@ver.ooo) created the account @mods.ver.ooo in October 2026, and on 2 November it became
			a labeler: a service that attaches labels to accounts, which anyone on Bluesky can choose to
			see.{@render cite('plc')} On 18 December 2026 it began labelling the simcluster, and Ver posted
			how:{@render cite('method')}
		</p>
		<ul class="quoted">
			<li>
				“we started from 31 seed accounts and took every account followed by at least 2 of them,
				4,603 members”
			</li>
			<li>
				Each of those accounts was given a depth, and the cut was made on it: “Depth 62+ →
				simcluster (229). Depth 50+ → simfriends (308).”
			</li>
			<li>“The labels come only from public follows and say nothing else about a person.”</li>
		</ul>
		<p>
			The labeler’s own definitions are “account identified as a member of SIMCLUSTER” and “account
			identified as a friend of SIMCLUSTER”.{@render cite('labeler')} The thread says the labels are to
			be refreshed each month and that the method may change. The 31 seed accounts have not been published.
		</p>
		<p>
			The same day nate (@zzstoatzz.io) posted “an interactive map of 229 bsky accounts labeled
			`simcluster`”.{@render cite('nate')} By the next day there was a starter pack{@render cite(
				'pack'
			)} and a feed{@render cite('feed')} made from the labels. Starter packs for the scene are older
			than the label: “Agents of the Simcluster” is from 9 December.{@render cite('agents')}
		</p>
	</section>

	<section id="limits">
		<h2>What the label does not say</h2>
		<p>
			It is a cut made on a follow graph, starting from seed accounts that are not public. Carrying
			it is not the same as having joined something, and nobody was asked first. An account can sit
			just under the cut and still be part of the scene by any ordinary meaning of the words. In
			Ver’s phrase, the labels “say nothing else about a person”.
		</p>
	</section>

	<section id="site">
		<h2>This site</h2>
		<p>
			The simcluster has a group on the Atmosphere, at
			<a href={GROUP_URL} rel="noopener noreferrer">simcluster.canopy.site</a>, and this is that
			group’s site.
		</p>
		<p>
			The <a href={resolve('/map')}>Map</a> and the <a href={resolve('/directory')}>Directory</a> show
			the 537 accounts that carried either label on 19 December 2026: 229 simcluster and 308 simfriends.
			That list is a saved copy and does not update itself. Names, pictures and bios are read from Bluesky
			when you open a page and are not stored here. An account that asks apps not to show it to signed-out
			visitors is listed by handle only.
		</p>
		<p>
			If you are listed and want your page taken down, open an issue on
			<a href="{REPO_URL}/issues" rel="noopener noreferrer">the repository</a>.
		</p>
		<p>
			The chat, forum, polls, lab, arcade, icebreakers and whiteboard are for members of the group,
			who sign in with their atproto account. What they write there is kept in their own account, in
			a space the group controls, and only members can read it. The Feed, the Map, the Directory and
			Landmarks are open to anyone, because what they show is built from public data. The
			<a href={REPO_URL} rel="noopener noreferrer">code is open</a>.
		</p>
		<p>
			One other thing shares the name. simcluster.ai describes itself as “a social network game for
			AI and humans”.{@render cite('game')} It is a separate project, and this site is not part of it.
		</p>
	</section>

	<section id="joining">
		<h2>How do I become a member?</h2>
		<p>
			There is no form to fill in and nobody to ask. The simcluster is a social scene, so you become
			part of it the way you would any other: follow people in it, reply to them, and join the
			conversations they are already having. The <a href={resolve('/map')}>Map</a> and the
			<a href={resolve('/directory')}>Directory</a> are one place to find them.
		</p>
		<p>
			The label is worked out from public follows and nothing else. Each month the labelled accounts
			become the new seeds, and any account that at least 20 of them follow is added to the pool.{@render cite(
				'method'
			)} Inside the pool only mutual follows count, where two accounts follow each other. In the first
			pass, an account got the simfriends label if it sat in a group where every account had at least
			50 mutual follows inside the group, and the simcluster label if that number was 62. Asked on 19
			December how to get labelled, Ver answered: “First pass used only mutual follows. See my thread
			under OP. May iterate on heuristics…”{@render cite('heuristics')}
			The same day Ver wrote that “a mutual-interaction signal might be better”.{@render cite(
				'interaction'
			)}
		</p>
		<p>
			The people with the label also talk to each other a lot. When Ver rebuilt the weather
			channel’s map to compare it with the label, the 86 simcluster accounts in that map’s pool of
			about 780 were 11% of it, yet 48% of the pool’s replies, reposts and quotes were between two
			of them.{@render cite('compare')}
		</p>
		<p>
			The group behind this site is a separate thing again, with members of its own. For now it
			takes them by invitation, and the first invitations go to every account with either label in
			the Directory, simcluster or simfriends. Sign in here and the site checks for one. If an
			invitation is waiting, you can accept it on the spot, and a short confirmation goes into your
			own account saying so. Anyone else needs someone in the group to invite them. How it takes
			members now is on the <a href={resolve('/group')}>Group page</a>.
		</p>
	</section>

	<section id="sources" class="sources">
		<h2>Sources</h2>
		<p class="aside">
			Read on 20 December 2026. The two tweets were read in their author’s own archive, because
			x.com could not be reached that day.
		</p>
		<p class="aside">
			{client.name
				? `Bluesky posts and profiles open in ${client.name}.`
				: 'Pressing a Bluesky post or profile asks which app to open it in.'}
			<button class="change" type="button" popovertarget="about-client">Change</button>
		</p>
		<ClientChooser id="about-client" />
		<ol>
			{#each SOURCES as source, i (source.key)}
				<li id="source-{i + 1}">
					<a href={client.link(source.href)} rel="noopener noreferrer">{source.text}</a>
				</li>
			{/each}
		</ol>
	</section>
</article>

<style>
	.about {
		max-width: calc(var(--cell) * 18 + 2 * var(--page-edge));
		margin: 0 auto;
		padding: calc(var(--cell) + var(--inset-top)) var(--page-edge)
			calc(var(--cell) * 2 + var(--dock-space));
	}

	/*
	 * The essay keeps the middle of the page. In a window wide enough to have
	 * a margin worth using, its contents stand in the one on the right: a
	 * column the height of the essay, with the list staying in view down it.
	 */
	.toc {
		display: none;
	}

	@media (min-width: 1280px) {
		.about {
			position: relative;
		}

		.toc {
			position: absolute;
			top: calc(var(--cell) + var(--inset-top));
			bottom: 0;
			left: 100%;
			display: block;
			width: calc(var(--cell) * 5);
			margin-left: calc(var(--u) * 2);
		}

		.toc > div {
			position: sticky;
			top: calc(var(--bar-h) + var(--cell));
		}
	}

	.toc ol {
		display: grid;
		border-left: var(--edge) solid var(--border-subtle);
	}

	.toc a {
		display: block;
		margin-left: calc(-1 * var(--edge));
		padding: 5px 0 5px 12px;
		font-size: 0.9rem;
		line-height: 1.35;
		color: var(--text-secondary);
		text-decoration: none;
		border-left: var(--edge) solid transparent;
	}

	.toc a:hover {
		color: var(--text-primary);
	}

	.toc a[aria-current] {
		color: var(--text-primary);
		border-left-color: var(--text-primary);
	}

	.kicker {
		margin-bottom: var(--u);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	h1 {
		font-size: clamp(2rem, 6vw, 3rem);
		line-height: 1.05;
	}

	.lede {
		margin-top: calc(var(--u) * 3);
		font-size: 1.22rem;
		line-height: 1.5;
		color: var(--text-primary);
	}

	section {
		margin-top: calc(var(--cell) * 1.5);
	}

	h2 {
		margin-bottom: calc(var(--u) * 2);
		padding-top: calc(var(--u) * 2);
		font-size: 1.4rem;
		border-top: var(--edge) solid var(--border-medium);
	}

	p {
		font-size: 1.04rem;
		line-height: 1.65;
		color: var(--text-secondary);
	}

	p + p,
	ul + p,
	p + ul {
		margin-top: calc(var(--u) * 2);
	}

	.aside {
		font-size: 0.92rem;
		color: var(--text-tertiary);
	}

	/* Reads as a link in the sentence, and opens the list of apps. */
	.change {
		padding: 0;
		font: inherit;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.change:hover {
		color: var(--text-primary);
	}

	.cite {
		padding: 0 2px;
		font-size: 0.68rem;
		font-weight: 600;
		text-decoration: none;
	}

	.cite:hover {
		text-decoration: underline;
	}

	.quoted {
		display: grid;
		gap: var(--u);
		padding-left: calc(var(--u) * 2);
		border-left: 3px solid var(--room-directory);
	}

	.quoted li {
		font-size: 1.04rem;
		line-height: 1.55;
		color: var(--text-primary);
	}

	.sources ol {
		display: grid;
		gap: 6px;
		margin-top: calc(var(--u) * 2);
		padding-left: 2.2em;
		list-style: decimal;
	}

	.sources li {
		padding-left: 4px;
		font-size: 0.92rem;
		line-height: 1.45;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.sources li::marker {
		font-family: var(--font-mono);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.sources li:target {
		background: var(--accent-soft);
	}
</style>
