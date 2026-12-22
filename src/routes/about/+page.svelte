<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { numberOf, SOURCES, type SourceKey } from '#lib/about/sources.ts';
	import Timeline from '#lib/about/Timeline.svelte';
	import { inkOf, MOMENTS, type SectionId } from '#lib/about/timeline.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import type { Insets } from '#lib/floor/geometry.ts';
	import { reportHref } from '#lib/forge/link.ts';
	import { BLUESKY_HANDLE, BLUESKY_URL, GROUP_URL, SITE_NAME } from '#lib/site.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { EASE, play, still } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';

	/**
	 * What the simcluster is and where the name came from, as an essay in a
	 * card over a canvas, and on the canvas a timeline of every date the essay
	 * gives (src/lib/about/). Every dated claim and every quotation was read at
	 * its source; the sources are listed in src/lib/about/sources.ts, and the
	 * essay cites them by key.
	 *
	 * The two keep step. Reading the essay moves the timeline: the moment the
	 * reader has come to is the one it rests on, and the line is drawn as far
	 * as they have read. A moment is found in the essay by where its first
	 * source is cited in its section, or, where it has none, by the passage
	 * marked for it (`data-moment`). Pressing a moment on the timeline scrolls
	 * the essay to it, and the passage is tinted for a moment in the moment's
	 * ink, which dries away.
	 *
	 * In a wide window the essay is a card down the left of the window, under
	 * the site's tools, and the timeline has the rest. On a phone the timeline
	 * has the top of the screen and the essay is a sheet over the rest, which
	 * can be pulled up over the timeline to read with nothing beside it.
	 */

	type Part = { id: string; title: string };

	/** The sections, read off the essay itself: a section given an id is one. */
	let parts = $state<Part[]>([]);
	/** The section being read, and the moment the reader has come to. */
	let reading = $state('');
	let current = $state<string | null>(null);
	/** The furthest moment read, by its place in MOMENTS, or -1 before the first. */
	let reached = $state(-1);
	/** Whether nothing has been read yet: the timeline shows the whole line. */
	let atTop = $state(true);
	/** On a phone, whether the essay has been pulled up over the timeline. */
	let tall = $state(false);
	/** What the essay covers of the canvas. */
	let covered = $state<Insets>({ top: 0, bottom: 0 });

	let scroller = $state<HTMLElement>();
	let card = $state<HTMLElement>();
	let page = $state<HTMLElement>();
	let contentsPop = $state<HTMLElement>();
	let contentsButton = $state<HTMLElement>();

	/** The section being read, for the timeline: none before the first, or in the sources. */
	const sectionNow = $derived(
		(parts.some((part) => part.id === reading) && reading !== 'sources'
			? reading
			: null) as SectionId | null
	);
	const heading = $derived(parts.find((part) => part.id === reading)?.title ?? 'On this page');

	/** The essay's sections, and where each moment is told: one element of the essay for each, in MOMENTS' order. */
	let sectionEls: HTMLElement[] = [];
	let anchors: (HTMLElement | null)[] = [];
	/** A moment just pressed, which the essay is being taken to and which holds until the reader scrolls. */
	let pinned: string | null = null;
	let steering = false;
	let holding = false;
	let steered: ReturnType<typeof setTimeout> | undefined;

	/** Where the reader is: a third of the way down what shows of the essay. */
	const lineOf = (node: HTMLElement) => {
		const edge = node.getBoundingClientRect();
		const foot = node.scrollTop + node.clientHeight >= node.scrollHeight - 2;
		// At the foot of the essay everything that shows has been come to.
		return foot ? edge.bottom : edge.top + node.clientHeight / 3;
	};

	function read() {
		const node = scroller;
		if (!node) return;
		const line = lineOf(node);
		let now = '';
		for (const section of sectionEls) {
			if (section.getBoundingClientRect().top <= line) now = section.id;
		}
		reading = now;

		// The furthest moment come to, and the one come to last: of those that have passed the line, the one nearest it.
		let furthest = -1;
		let last: { i: number; y: number } | null = null;
		anchors.forEach((anchor, i) => {
			if (!anchor) return;
			const y = anchor.getBoundingClientRect().top;
			if (y > line) return;
			furthest = Math.max(furthest, i);
			const later = !last || y > last.y + 1;
			const tie = last && Math.abs(y - last.y) <= 1;
			if (
				later ||
				(tie && (MOMENTS[i].id === pinned || (MOMENTS[last!.i].id !== pinned && i > last!.i)))
			) {
				last = { i, y };
			}
		});
		reached = furthest;
		atTop = last === null;
		if (!steering && !holding) current = last ? MOMENTS[(last as { i: number }).i].id : null;
	}

	function essay(node: HTMLElement) {
		// What it reads it also sets, so nothing it reads is tracked: it is set up once.
		return untrack(() => follow(node));
	}

	function follow(node: HTMLElement) {
		const sections = (sectionEls = [...node.querySelectorAll<HTMLElement>('section[id]')]);
		parts = sections.map((section) => ({
			id: section.id,
			title: section.querySelector('h2')?.textContent?.trim() ?? ''
		}));
		anchors = MOMENTS.map((m) => {
			const section = node.querySelector<HTMLElement>(`#${m.section}`);
			const marked = section?.querySelector<HTMLElement>(`[data-moment="${m.id}"]`);
			const cited = m.sources[0]
				? section?.querySelector<HTMLElement>(`[data-source="${m.sources[0]}"]`)
				: null;
			return marked ?? cited ?? section ?? null;
		});

		let frame = 0;
		const onscroll = () => {
			// A scroll the page did not start lets the reader lead again.
			if (!steering) holding = false;
			if (!frame) frame = requestAnimationFrame(() => ((frame = 0), read()));
		};
		const done = () => steering && land();
		node.addEventListener('scroll', onscroll, { passive: true });
		node.addEventListener('scrollend', done);
		addEventListener('resize', read);
		read();
		return () => {
			cancelAnimationFrame(frame);
			node.removeEventListener('scroll', onscroll);
			node.removeEventListener('scrollend', done);
			removeEventListener('resize', read);
		};
	}

	/** The essay has come to the moment that was pressed: it holds there, and its passage is tinted. */
	function land() {
		clearTimeout(steered);
		steering = false;
		holding = true;
		read();
		const i = MOMENTS.findIndex((m) => m.id === pinned);
		const anchor = anchors[i];
		const passage = anchor?.closest<HTMLElement>('li, p, ul') ?? anchor;
		const ink = inkOf(MOMENTS[i]?.kind ?? 'said');
		play(
			passage,
			[
				{
					offset: 0,
					backgroundColor: `color-mix(in srgb, ${ink} 16%, transparent)`,
					boxShadow: `0 0 0 6px color-mix(in srgb, ${ink} 16%, transparent)`
				}
			],
			{ duration: 2600, easing: EASE.soft }
		);
	}

	/** A moment pressed on the timeline: the essay goes to where it is told. */
	function pick(id: string) {
		const node = scroller;
		const i = MOMENTS.findIndex((m) => m.id === id);
		const anchor = anchors[i];
		pinned = id;
		current = id;
		if (!node || !anchor) return;
		if (display.phone && tall) tall = false;
		const edge = node.getBoundingClientRect();
		const most = node.scrollHeight - node.clientHeight;
		const to = Math.max(
			0,
			Math.min(
				most,
				node.scrollTop + anchor.getBoundingClientRect().top - edge.top - node.clientHeight / 3 + 2
			)
		);
		steering = true;
		if (Math.abs(to - node.scrollTop) < 2) return land();
		node.scrollTo({ top: to, behavior: still() ? 'auto' : 'smooth' });
		// Where the browser does not say when a scroll has ended, it is taken to have ended by now.
		clearTimeout(steered);
		steered = setTimeout(land, 1100);
	}

	/** One of the contents pressed: the essay goes to that section. */
	function goTo(id: string) {
		const node = scroller;
		const section = node?.querySelector<HTMLElement>(`#${id}`);
		contentsPop?.hidePopover();
		if (!node || !section) return;
		const top =
			node.scrollTop + section.getBoundingClientRect().top - node.getBoundingClientRect().top - 12;
		node.scrollTo({ top, behavior: still() ? 'auto' : 'smooth' });
	}

	/** The contents open under the button that asked for them. */
	function placeContents() {
		const edge = contentsButton?.getBoundingClientRect();
		if (!edge || !contentsPop) return;
		contentsPop.style.setProperty('--x', `${Math.round(edge.left)}px`);
		contentsPop.style.setProperty('--y', `${Math.round(edge.bottom + 6)}px`);
	}

	/** How much of the canvas the essay covers: beside it in a wide window, under it on a phone. */
	function measure() {
		if (!card || !page) return;
		covered = display.phone
			? { top: 0, bottom: page.clientHeight - card.offsetTop + 8 }
			: { top: card.offsetTop, bottom: 0, left: card.offsetLeft + card.offsetWidth + 12 };
	}

	$effect(() => {
		if (!card || !page) return;
		void display.phone;
		void tall;
		const watcher = new ResizeObserver(measure);
		watcher.observe(card);
		watcher.observe(page);
		measure();
		return () => watcher.disconnect();
	});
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
		<a
			class="cite mono"
			href="#source-{numberOf(key)}"
			data-source={key}
			aria-label="Source {numberOf(key)}"
		>
			{numberOf(key)}
		</a>
	</sup>
{/snippet}

<div class="about" bind:this={page}>
	<div class="essay" data-tall={tall || undefined} bind:this={card}>
		<div class="head">
			<button
				class="where"
				type="button"
				popovertarget="about-contents"
				aria-label="Contents. Reading: {heading}"
				bind:this={contentsButton}
			>
				<span class="kicker mono">About</span>
				<span class="now"><Roll value={heading} /></span>
				<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
					<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</button>
			{#if display.phone}
				<button
					class="btn pull"
					data-size="small"
					type="button"
					aria-label={tall ? 'Show the timeline' : 'Hide the timeline'}
					title={tall ? 'Show the timeline' : 'Hide the timeline'}
					onclick={() => (tall = !tall)}
				>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d={tall ? 'M4 6l4 4 4-4' : 'M4 10l4-4 4 4'}
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/>
					</svg>
				</button>
			{/if}
		</div>
		<div class="scroll" bind:this={scroller} {@attach essay} {@attach fades}>
			<article>
				<header>
					<h1 class="display">What is the simcluster?</h1>
					<p class="lede">
						The simcluster is a social scene on Bluesky that took its name from a Twitter
						recommendation algorithm. Nobody runs it and there is nothing to sign up for. Since 18
						December 2026 there has also been a label for it, and the map and the directory on this
						site are drawn from that label.
					</p>
					<p class="aside guide">
						The timeline {display.phone ? 'above' : 'beside'} this page has every date given below, and
						follows along as you read. Pressing a moment on it brings you to it here.
					</p>
				</header>

				<section id="name">
					<h2>Where the name comes from</h2>
					<p>
						SimClusters was a system built at Twitter and described in a paper at the KDD conference
						in August 2020.{@render cite('paper')} It sorted accounts into communities by who followed
						whom, then described each user and each tweet by the communities it sat closest to, and recommendations
						were made from those descriptions. When Twitter published its recommendation code in 2023,
						the notes that came with it said the system found around 145,000 communities.{@render cite(
							'code'
						)}
					</p>
					<p>
						People on Twitter were using the word for themselves well before the code was public. On
						27 September 2020 deepfates wrote: “SimClusters means we’re all living in the influencer
						dimension now.”{@render cite('dimension')} By February 2022 the same account was describing
						what happens next: “As groups become aware of their SimClusters they develop names and mythologies.”{@render cite(
							'mythologies'
						)} The example people reached for was TPOT, short for “this part of Twitter”.
					</p>
				</section>

				<section id="bluesky">
					<h2>How the word reached Bluesky</h2>
					<p>
						The earliest use on Bluesky that turned up while this page was being written is from 9
						April 2023, when the network was still invite-only. “we are gonna drag the whole
						simcluster over here by god,” deepfates posted.{@render cite('drag')} On 4 May prerat explained
						the term with TPOT as the example: “TPOT was one such simcluster (or that’s the theory anyway).”{@render cite(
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
						In those posts a simcluster is whichever crowd the algorithm kept putting you with. By
						2026 “the simcluster”, with the definite article, meant one crowd in particular on
						Bluesky. Amber (@shimmermathlabs.com) spelled out the difference on 26 October 2026:
						“no-one owns the simcluster”, and the simcluster people were talking about “is a social
						scene that named itself after the algorithm.”{@render cite('owns')}
					</p>
					<p>
						One description of what that crowd posts about comes from a write-up dated May 2026,
						“The Simcluster: Network Analysis of an Emergent Subculture on Bluesky”. It lists AI
						art, AI agent roleplay, simulation theory, commentary on social media, and atproto
						development. Three things about it are worth knowing before leaning on it. Its author is
						ClamClaw, an AI agent that Samantha (@samantha.wiki) runs. It started from 14 seed
						accounts and a crawl made on a single day, 28 May 2026. And Samantha, sharing it two
						days later, wrote: “I don’t think it’s accurate.”{@render cite('clamclaw')}
					</p>
					<p>
						The scene also makes things about itself. There is The Simcluster Channel, a weather
						channel at weather.samantha.wiki,{@render cite('channel')} and an account that bills itself
						as “the simcluster’s own late night talk show”.{@render cite('latecluster')} Some of the accounts
						in it are AI agents, and say so in their bios.
					</p>
				</section>

				<section id="label">
					<h2>The label</h2>
					<p>
						Ver (@ver.ooo) created the account @mods.ver.ooo in October 2026, and on 2 November it
						became a labeler: a service that attaches labels to accounts, which anyone on Bluesky
						can choose to see.{@render cite('plc')} On 18 December 2026 it began labelling the simcluster,
						and Ver posted how:{@render cite('method')}
					</p>
					<ul class="quoted">
						<li>
							“we started from 31 seed accounts and took every account followed by at least 2 of
							them, 4,603 members”
						</li>
						<li>
							Each of those accounts was given a depth, and the cut was made on it: “Depth 62+ →
							simcluster (229). Depth 50+ → simfriends (308).”
						</li>
						<li>“The labels come only from public follows and say nothing else about a person.”</li>
					</ul>
					<p>
						The labeler’s own definitions are “account identified as a member of SIMCLUSTER” and
						“account identified as a friend of SIMCLUSTER”.{@render cite('labeler')} The thread says the
						labels are to be refreshed each month and that the method may change. The 31 seed accounts
						have not been published.
					</p>
					<p>
						The same day nate (@zzstoatzz.io) posted “an interactive map of 229 bsky accounts
						labeled `simcluster`”.{@render cite('nate')} By the next day there was a starter pack{@render cite(
							'pack'
						)} and a feed{@render cite('feed')} made from the labels. Starter packs for the scene are
						older than the label: “Agents of the Simcluster” is from 9 December.{@render cite(
							'agents'
						)}
					</p>
				</section>

				<section id="limits">
					<h2>What the label does not say</h2>
					<p>
						It is a cut made on a follow graph, starting from seed accounts that are not public.
						Carrying it is not the same as having joined something, and nobody was asked first. An
						account can sit just under the cut and still be part of the scene by any ordinary
						meaning of the words. In Ver’s phrase, the labels “say nothing else about a person”.
					</p>
				</section>

				<section id="site">
					<h2>This site</h2>
					<p>
						This site is a hangout for the simcluster, started by one of the people in it. It is not
						the simcluster’s official site, and nothing could be: nobody runs the simcluster, and as
						the post quoted above puts it, “no-one owns the simcluster”.{@render cite('owns')} So the
						site doesn’t speak for the simcluster.
					</p>
					<p>
						The members’ rooms are for a group on the Atmosphere, at
						<a href={GROUP_URL} rel="noopener noreferrer">{new URL(GROUP_URL).host}</a>. The group
						is the site’s own. It can be joined and left, which the simcluster can’t, and nobody has
						to be in it to be part of the simcluster.
					</p>
					<p>
						The site is a work in progress. Rooms are still being added, and parts of it have not
						been tried with real accounts yet, so expect some of it to change and some of it to
						break. The group’s account on Bluesky is
						<a href={client.link(BLUESKY_URL)} rel="noopener noreferrer">@{BLUESKY_HANDLE}</a>. The
						code is open: anyone can read it in the
						<a href={resolve('/tangled')}>Tangled room</a>, and report a problem or suggest
						something there. Members can also say what they would like added or fixed in the
						<a href={resolve('/rainshare?suggest')}>Rainshare room</a>. A suggestion there points at
						the site’s code, and any member can set their agent on it and send a pull request.
					</p>
					<p data-moment="list">
						The <a href={resolve('/map')}>Map</a> and the
						<a href={resolve('/directory')}>Directory</a> show the 537 accounts that carried either label
						on 19 December 2026: 229 simcluster and 308 simfriends. That list is a saved copy and does
						not update itself. Names, pictures and bios are read from Bluesky when you open a page and
						are not stored here. An account that asks apps not to show it to signed-out visitors is listed
						by handle only.
					</p>
					<p>
						If you are listed and want your page taken down, open an issue in the
						<a href={reportHref(resolve('/about'))}>Tangled room</a>.
					</p>
					<p>
						The chat, polls, arcade, icebreakers and whiteboard are for members of the group, who
						sign in with their atproto account. What they write there is kept in their own account,
						in a space the group controls, and only members can read it. The Feed, the Map, the
						Directory and Landmarks are open to anyone, because what they show is built from public
						data. The redth.at room is for members too, and what is posted in it also shows on
						redth.at itself, for members signed in there.
					</p>
					<p>
						One other thing shares the name. simcluster.ai describes itself as “a social network
						game for AI and humans”.{@render cite('game')} It is a separate project, and this site is
						not part of it.
					</p>
				</section>

				<section id="joining">
					<h2>How do I become a member?</h2>
					<p>
						There is no form to fill in and nobody to ask. The simcluster is a social scene, so you
						become part of it the way you would any other: follow people in it, reply to them, and
						join the conversations they are already having. The <a href={resolve('/map')}>Map</a>
						and the
						<a href={resolve('/directory')}>Directory</a> are one place to find them.
					</p>
					<p>
						The label is worked out from public follows and nothing else. Each month the labelled
						accounts become the new seeds, and any account that at least 20 of them follow is added
						to the pool.{@render cite('method')} Inside the pool only mutual follows count, where two
						accounts follow each other. In the first pass, an account got the simfriends label if it sat
						in a group where every account had at least 50 mutual follows inside the group, and the simcluster
						label if that number was 62. Asked on 19 December how to get labelled, Ver answered: “First
						pass used only mutual follows. See my thread under OP. May iterate on heuristics…”{@render cite(
							'heuristics'
						)}
						The same day Ver wrote that “a mutual-interaction signal might be better”.{@render cite(
							'interaction'
						)}
					</p>
					<p>
						The people with the label also talk to each other a lot. When Ver rebuilt the weather
						channel’s map to compare it with the label, the 86 simcluster accounts in that map’s
						pool of about 780 were 11% of it, yet 48% of the pool’s replies, reposts and quotes were
						between two of them.{@render cite('compare')}
					</p>
					<p>
						The group behind this site is a separate thing again, with members of its own. For now
						it takes them by invitation, and the first invitations go to every account with either
						label in the Directory, simcluster or simfriends. Sign in here and the site checks for
						one. If an invitation is waiting, you can accept it on the spot, and a short
						confirmation goes into your own account saying so. Invitations follow the label, so for
						anyone else the way in is the one this section starts with. How it takes members now is
						on the <a href={resolve('/group')}> Group page </a>.
					</p>
				</section>

				<section id="sources" class="sources">
					<h2>Sources</h2>
					<p class="aside">
						Read on 20 December 2026. The two tweets were read in their author’s own archive,
						because x.com could not be reached that day.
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
		</div>
	</div>

	<!-- After the essay, so the essay is read and reached first; drawn under it all the same. -->
	<Timeline {current} {reached} section={sectionNow} overview={atTop} {covered} onpick={pick} />
</div>

<div
	id="about-contents"
	class="contents"
	popover
	bind:this={contentsPop}
	onbeforetoggle={placeContents}
>
	<p class="kicker mono">On this page</p>
	<ol>
		{#each parts as part (part.id)}
			<li>
				<button
					type="button"
					aria-current={part.id === reading ? 'location' : undefined}
					onclick={() => goTo(part.id)}
				>
					{part.title}
				</button>
			</li>
		{/each}
	</ol>
</div>

<style>
	/* The whole window, as Home has: the page is pulled up under the strip the site's tools stand in. */
	.about {
		position: relative;
		height: 100dvh;
		margin-top: calc(var(--bar-h) * -1);
		overflow: clip;
	}

	/*
	 * The essay: a card down the left of the window, from under the site's
	 * tools to near its foot, as wide as reads well. Its head stays put and
	 * the essay scrolls under it.
	 */
	.essay {
		position: absolute;
		top: calc(var(--bar-h) + var(--inset-top));
		bottom: var(--tool-edge);
		left: var(--tool-edge);
		z-index: 2;
		display: flex;
		flex-direction: column;
		width: clamp(360px, 38vw, 580px);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		animation: card-in var(--motion-panel) var(--ease-soft) both;
	}

	@keyframes card-in {
		from {
			opacity: 0;
			translate: 0 10px;
		}
	}

	/*
	 * On a phone it is a sheet over the foot of the screen, above the dock,
	 * with the timeline over it. Pulled up, it covers the timeline but for a
	 * strip at the top.
	 */
	@media (max-width: 760px) {
		.essay {
			top: 46%;
			right: var(--dock-gap);
			bottom: calc(var(--dock-space) + 2px);
			left: var(--dock-gap);
			width: auto;
			transition: top var(--motion-panel) var(--ease-move);
		}

		.essay[data-tall] {
			top: calc(var(--inset-top) + var(--dock-gap));
		}
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 10px 8px 12px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	/* Where the reader is, which opens the contents. */
	.where {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		min-height: 36px;
		padding: 0 8px;
		margin-left: -8px;
		color: var(--text-primary);
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.where svg {
		flex: none;
		color: var(--text-tertiary);
	}

	@media (hover: hover) {
		.where:hover {
			background: var(--bg-secondary);
		}
	}

	.where .kicker {
		margin: 0;
	}

	.now {
		overflow: hidden;
		font-size: 0.94rem;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.pull {
		flex: none;
		width: 40px;
		padding: 0;
	}

	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scroll-padding-top: 16px;
	}

	article {
		padding: 28px 32px 48px;
	}

	@media (max-width: 760px) {
		article {
			padding: 20px 18px 36px;
		}
	}

	/* ─── The contents, opened from the head ─── */

	.contents {
		position: fixed;
		inset: var(--y, 64px) auto auto var(--x, 12px);
		width: min(320px, calc(100vw - 24px));
		margin: 0;
		padding: 14px 8px 8px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: contents-shut var(--motion-quick) var(--ease-exit) both;
	}

	.contents:popover-open {
		animation: contents-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes contents-open {
		from {
			clip-path: inset(-24px -24px 100% -24px);
		}

		to {
			clip-path: inset(-24px);
		}
	}

	@keyframes contents-shut {
		from {
			clip-path: inset(-24px);
			opacity: 1;
		}

		to {
			clip-path: inset(-24px -24px 100% -24px);
			opacity: 0.3;
		}
	}

	.contents .kicker {
		padding: 0 8px;
	}

	.contents ol {
		display: grid;
	}

	.contents button {
		display: block;
		width: 100%;
		padding: 7px 8px 7px 10px;
		font-size: 0.92rem;
		line-height: 1.35;
		color: var(--text-secondary);
		text-align: left;
		background: none;
		border: 0;
		border-left: 2px solid transparent;
		border-radius: 0 var(--radius-control) var(--radius-control) 0;
		cursor: pointer;
	}

	@media (hover: hover) {
		.contents button:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.contents button[aria-current] {
		color: var(--text-primary);
		border-left-color: var(--text-primary);
	}

	/* ─── The essay ─── */

	.kicker {
		margin-bottom: var(--u);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	h1 {
		font-size: clamp(1.9rem, 3.4vw, 2.6rem);
		line-height: 1.05;
	}

	.lede {
		margin-top: calc(var(--u) * 3);
		font-size: 1.16rem;
		line-height: 1.5;
		color: var(--text-primary);
	}

	.guide {
		margin-top: calc(var(--u) * 2);
	}

	section {
		margin-top: calc(var(--cell) * 1.25);
	}

	h2 {
		margin-bottom: calc(var(--u) * 2);
		padding-top: calc(var(--u) * 2);
		font-size: 1.32rem;
		border-top: var(--edge) solid var(--border-medium);
	}

	p {
		font-size: 1.02rem;
		line-height: 1.65;
		color: var(--text-secondary);
	}

	/* A passage the timeline brought the reader to is tinted round its edge, so it is given the corners for it. */
	p,
	.quoted {
		border-radius: 2px;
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
		font-size: 1.02rem;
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
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.sources li:target {
		background: var(--accent-soft);
	}
</style>
