/**
 * What Typing speed gives people to type, other than its common words
 * (typing.ts): sentences for Sentences and No mistakes, and passages for
 * Passage. All of it is from the docs and the blog at atproto.com, word for
 * word, as they stood in their repository
 * (https://github.com/bluesky-social/atproto-website) at commit 5faa681, of
 * 17 December 2026. Links, bold and italics are taken off, curly quotes are
 * straight, and one title has a colon for its long dash.
 *
 * The text is Bluesky Social PBC's and its contributors', and is here under
 * Creative Commons Attribution 4.0, not this repository's own licence. That
 * asks for each writer to be credited and for changes to be said, which the
 * game's page does from this list (src/routes/arcade/typing).
 *
 * A line is in here only if every character of it is on an ordinary
 * keyboard: straight quotes, no dashes longer than a hyphen, no accents.
 * texts.test.ts holds the list to that.
 *
 * The text is only needed on the game's own page, so nothing the rest of
 * the site loads should import this file.
 */

/** A page of the docs, or a post on the blog. */
export type Source = {
	title: string;
	/** Who the page says wrote it, or Bluesky, whose docs they are, where it doesn't say. */
	by: string;
	/** The year it was posted, where the page has a date. */
	year?: number;
	/** Where it is on SITE. */
	path: string;
	sentences: readonly string[];
	passages: readonly string[];
};

/** The site it is all from, and the licence it is under. */
export const SITE = 'https://atproto.com';
export const LICENCE = 'https://creativecommons.org/licenses/by/4.0/';

export const SOURCES: readonly Source[] = [
	{
		title: 'Atproto Ethos',
		by: 'Daniel Holmgren',
		path: '/articles/atproto-ethos',
		sentences: [
			'The first and most obvious influence on atproto is the web itself.',
			'A hyperlink is a link in a document that navigates you to another document.',
			"This sounds a little obvious when spelled out, but it's actually a radical idea.",
			"There's no need for distributors, document certifiers or central registries of documents.",
			'However, in this evolution, we also lost something.',
			'The introduction of distributed systems also introduces distributed problems.',
			'Many consumers tap into this event log.',
			'If a consumer goes offline, when it comes back it can pick back up where it left off.',
			'Identities exist independent of any given host or application and can move between them fluidly.',
			'Services can join permissionlessly and operate under their own policies.',
			'The web requires a fair bit of trust with the services you interact with.',
			"You have to trust your client device of course, but that's it.",
			'This is mitigated once again by lazy trust.'
		],
		passages: [
			"The evolution of the document-based web into the modern web should not be seen as a failure of the web. Rather, it's a testament to its success. The idea, ethos, and primitives that the web was built on were powerful and flexible enough to facilitate the creation of essentially a second layer to the web.",
			"Discovering which device can serve you some data is a hard problem, especially with devices routinely coming on and offline at different addresses. And it may be the case that there is not a single online device that can send you the data that you're looking for!",
			"While there's something empowering about the idea of being able to do anything, it's also easy for this to fall into the tyranny of structurelessness - a collapse in coordination that prevents anything from actually getting done."
		]
	},
	{
		title: 'Atproto for distributed systems engineers',
		by: 'Bluesky',
		path: '/articles/atproto-for-distsys-engineers',
		sentences: [
			'We start by switching to a NoSQL cluster.',
			'Writing features is becoming a pain!',
			'To fix this, we need to write programs which generate precomputed views of our dataset.',
			'These views are essentially like cached queries.',
			'Sometimes our view servers crash and miss updates.',
			'The good news is that this architecture scales pretty well.',
			"It's a lot less convenient to build with, but it scales.",
			'We want lots of these servers working together.',
			'So how do we make all of these services work together?',
			"While we're at it, let's create a whole URL scheme for our records too.",
			"Why are we listening to the event stream if we're the one making the write?",
			"Because we're not the only ones making writes!"
		],
		passages: [
			"In a way, what we've done is custom-built a database by turning it inside-out. We simplified the canonical storage into a NoSQL cluster, and then built our own querying engine with the view servers. It's a lot less convenient to build with, but it scales.",
			"To fix this, we need to write programs which generate precomputed views of our dataset. These views are essentially like cached queries. We even duplicate the canonical data into these views so they're very fast.",
			"Why are we listening to the event stream if we're the one making the write? Because we're not the only ones making writes! There are lots of user repos generating events, and lots of apps writing to them!"
		]
	},
	{
		title: 'Product Guidelines',
		by: 'Bluesky',
		path: '/guides/product-guidelines',
		sentences: [
			'The short version: you are not starting from zero.',
			"Your sign-in screen is the first thing people see, so it's worth getting right.",
			'Just remember that the network already has the hardest part, which is the people.',
			"They feel purpose-built, but they're full of real people from day one.",
			"A general-purpose app can't know which posts are about tonight's game.",
			'Share your content as a post, and show the replies back in your app.',
			'Reuse it as-is when an existing record already means what you mean.',
			"Extend it when it's the same thing with extra data.",
			'Define your own for a genuinely new kind of thing, like a review, a ride, or a recipe.',
			'Publish it, and make it easy for other apps to read.',
			'Treat your Lexicons as a public API.'
		],
		passages: [
			"The short version: you are not starting from zero. Every atproto app launches into a network that already has people, relationships, and content in it. The best apps lean into that, whether they're built around posts or something else entirely, like a code forge or an events calendar.",
			"If your app speaks the same Lexicons as the app you're replacing, your users don't have to leave anything behind. Their posts and followers come with them, and they can keep talking to people who never switch.",
			"A sports app can filter posts down to one team, using known accounts, hashtags, and keywords, and show them next to its own scores and schedules. The filtering is the product. A general-purpose app can't know which posts are about tonight's game."
		]
	},
	{
		title: 'The AT Stack',
		by: 'Bluesky',
		path: '/guides/the-at-stack',
		sentences: [
			'Personal data servers, or PDSes, are your home in the cloud.',
			'Relays handle all of your events in real-time.',
			'Relays can be operated at different scales.',
			'App Views respond to XRPC calls over HTTP.',
			'As with Web search engines, users are free to select their aggregators.',
			'A Feed Generator service can host one or more algorithms.',
			'Other lexicons could include video, or long-form blogging, or collaborative coding.'
		],
		passages: [
			"Custom feeds, or feed generators, are services that provide custom algorithms to users through the AT Protocol. This allows users to choose their own timelines, whether it's an algorithmic For You page or a feed of entirely cat photos.",
			'Full-network relays track all repositories across the entire network, providing complete coverage. Partial-network relays might focus on specific communities, applications, or regions, reducing resource requirements.'
		]
	},
	{
		title: 'Protocol Overview',
		by: 'Bluesky',
		path: '/guides/overview',
		sentences: [
			'Relays collect data updates from many servers in to a single firehose.',
			'Federation was chosen to ensure the network is convenient to use and reliably available.'
		],
		passages: [
			"We assume that a Personal Data Server may fail at any time, either by going offline in its entirety, or by ceasing service for specific users. The goal of the AT Protocol is to ensure that a user can migrate their account to a new PDS without the server's involvement."
		]
	},
	{
		title: 'Glossary of terms',
		by: 'Bluesky',
		path: '/guides/glossary',
		sentences: [
			'The AT Protocol uses a lot of terms that may not be immediately familiar.',
			'A PDS, or Personal Data Server, is a server that hosts a user.',
			'An AppView is an application in the Atmosphere.',
			'Relays are an optimization and are not strictly necessary.',
			'Handles are domain names which are used to identify data repos.',
			'More than one handle may be assigned to a repo.',
			'Blobs are unstructured data stored inside a repo.',
			'Data repositories are signed merkle trees.',
			'Records in Spaces are not part of the public network.'
		],
		passages: []
	},
	{
		title: 'Introducing Hubble: A Public Mirror for the Whole Atmosphere',
		by: 'fig',
		year: 2026,
		path: '/blog/introducing-hubble-a-public-mirror-for-the-whole-atmosphere',
		sentences: [
			'But what happens when a PDS goes offline?',
			'An offline PDS is like a hole cut out of the database.',
			'If your app has saved a copy of the data it needs from it, you might be fine.',
			'When a PDS disappears, those repos are gone.',
			'Hard to take the leap without some support.',
			'Hubble will fully respect content deletion.',
			'Hubble mirrors the current state of the network, not its history.',
			'Even the number of different PDS implementations seems to grow by the day.',
			'Maybe one day a PDS will even try to stop their users from moving away.'
		],
		passages: [
			'For developers building in the Atmosphere, the answer is less comfortable. An offline PDS is like a hole cut out of the database. If your app has saved a copy of the data it needs from it, you might be fine.',
			'And also, to be realistic about it: some of these PDSes might not have robust backup plans, or the people running them might get bored, or a new implementation might have bugs, and all of this might lead to more PDSes to going offline.'
		]
	},
	{
		title: 'What if your RPG character could log in to any game?',
		by: 'rpg.actor',
		year: 2026,
		path: '/blog/rpg-actor',
		sentences: [
			'They represent hard-earned progress, tough choices, and relationships forged in perilous adventure.',
			'All of this from a single login that everyone can validate, but only you can control.',
			'Without a contract or keys, any developer can now enable your play to become more personal.',
			'It liberates our playful identities.',
			'As a developer, there are always surprising delights in finding your work recognized by others.',
			'Nobody is ever obligated to adopt the records you produce, yet anyone can.',
			'So, want to do something cool with all this?'
		],
		passages: [
			'There is a feeling of attachment that most fans of roleplaying games are familiar with when it comes to characters. More than just a collection of stats, these fictional personas become part of our identities, and reshape how we express ourselves.',
			"Now, any game developer can use the actor.rpg.sprite to represent you consistently within playable environments, and interact with your actor.rpg.stats to figure out if that skeleton's arrow just killed you or not.",
			'In the end, everything is just JSON and pixels, so there will never be a means to stop someone from copy-pasting Excalibur into their records but if there was ever a need to verify who really held The One Ring, then we might want to check the backing records from middleearth.quest.'
		]
	},
	{
		title: 'Serving the For You Feed',
		by: 'spacecowboy',
		year: 2026,
		path: '/blog/serving-the-for-you-feed',
		sentences: [
			'Being a single process makes it easy to manage.',
			"I don't need to mock or fake my storage layer.",
			'It keeps track of which posts have been returned.',
			'These logs are useful for analyzing how the feed is performing.',
			'Which means that the current setup could theoretically support all active users!',
			'To be publicly visible, I rent a small VPS on OVH.',
			'When the PC is down for maintenance, I can tell dispatch to return a canned post for all feed requests.'
		],
		passages: [
			"I think this provides a great example of how you can run a service on local infrastructure, combined with a VPS proxy. It's a cost-effective way to serve a feed to a large number of users without needing to invest in expensive cloud infrastructure."
		]
	},
	{
		title: 'MySky: Open, Controllable Feed Infrastructure for the Atmosphere',
		by: 'Jonathan Stray',
		year: 2026,
		path: '/blog/mysky-feed-infrastructure',
		sentences: [
			'What if anyone could create a new algorithm for social media?',
			'Most recommendation systems do their work in several stages.',
			'Every stage of this is controllable.',
			"These choices are normally buried deep inside a platform's logic.",
			'The response is a ranked list of post IDs.',
			"Commercial platforms constantly run experiments on their users but don't tell them or share the results.",
			'There is no value-free algorithm.',
			'Every feed is already making choices; MySky makes them visible, changeable, and constructive by default.',
			'Then tell us: what would you ask your algorithm to do?'
		],
		passages: [
			'One thing has been remarkably consistent across the whole history of social media: the platform decides what you see. You can follow, mute, like, and block, but the machinery that actually assembles your information environment has been mostly out of reach.',
			"Then it ranks those posts according to some definition of value. Finally, it makes adjustments, for example preventing the same person or topic from taking over the entire feed. These choices are normally buried deep inside a platform's logic."
		]
	},
	{
		title: 'Open Social Groups: the Vision',
		by: 'AT Protocol Team',
		year: 2026,
		path: '/blog/open-social-groups-vision',
		sentences: [
			'Many popular apps aim for synonymity with their function.',
			'You know what this reminds us of?',
			"That's right, the Unix philosophy!",
			"On last week's blog, we created the Democratic Assembly of Mole People.",
			'If you go to that URL, you will have your mind absolutely blown.',
			'Welcome to my Mole Facts Page!',
			'And what a landing page it is!',
			'On a fundamental level, building real stuff to exercise protocol designs is important!'
		],
		passages: [
			"Many popular apps aim for synonymity with their function. The name Duolingo practically describes the entire ecosystem of language learning apps; WhatsApp is globally associated with messaging. You know what this reminds us of? That's right, the Unix philosophy!"
		]
	},
	{
		title: 'An Intro to Atmospheric Groups',
		by: 'AT Protocol Team',
		year: 2026,
		path: '/blog/atmospheric-groups-intro',
		sentences: [
			'Like atproto accounts, groups can migrate across hosts.',
			"I'm impatient, though, so in the meantime I'm going to make my own group too!",
			'And did I mention delving earlier?',
			'Welcome to the Democratic Assembly of Mole People.',
			'Some records need to come from the group DID itself, like a pinned post at the top of a forum.'
		],
		passages: []
	},
	{
		title: 'Build an Atmospheric Website (with CodeTV)',
		by: 'Jim Ray',
		year: 2026,
		path: '/blog/atmospheric-website',
		sentences: [
			'I have to say, everyone completely understood the assignment, this turned out great.',
			'The only thing you need is an atproto account.',
			"You can even build a website that's nothing but embeds thanks to Blento.",
			"Running your own PDS is gratifying but it's a lot like running your own web server.",
			"And we've built some tutorials to help guide you.",
			'Filming the Web Dev Challenge was a ton of fun for me personally.'
		],
		passages: [
			'The Web Dev Challenge is a fantastic mix of novel nerdery, good-natured competition, and pushing at the limits of what developers can build quickly. So when Jason from CodeTV asked if we were interested in sponsoring an episode, it felt like a perfect fit.',
			"Running your own PDS is gratifying but it's a lot like running your own web server. You want to keep an eye on security, make sure you've got a strong backup plan, and whatever you do, don't lose your rotation keys."
		]
	},
	{
		title: 'Welcome to the New atproto.com',
		by: 'Alex Garnett',
		year: 2026,
		path: '/blog/new-site-2026',
		sentences: [
			'From the homepage, you can jump straight to building.',
			'This is the biggest part of the diff.',
			'Contributions are extremely welcome!',
			'The ethos of the AT Protocol is that we can just build things.',
			"Let's make that more real than ever."
		],
		passages: []
	},
	{
		title: 'Supporting the npmx Alpha Launch',
		by: 'Jim Ray',
		year: 2026,
		path: '/blog/npmx-alpha-launch',
		sentences: [
			'It was an open-ended question.',
			'No product announcement attached.',
			'Just curiosity, directed at a community that had opinions.',
			'What happened next is one of the best case scenarios of building on atproto.',
			'Within days, a repository appeared.'
		],
		passages: [
			"The community building npmx isn't trying to create another social network, it's trying to be a great npm browser. AT Protocol is infrastructure that makes npmx better, with baked-in features like portable identity, social features, data you control."
		]
	},
	{
		title: 'Developer Experience Goals for Atproto Spaces',
		by: 'AT Protocol Team',
		year: 2026,
		path: '/blog/devex-goals-for-spaces',
		sentences: [
			'Bookmarks, drafts, settings, and notes all fit here.',
			'Spaces change the calculus of this.',
			'A group host does for groups what a PDS does for users.',
			"It's the same account, with the same presence!",
			'Communities no longer have to be splintered across a dozen different platforms.'
		],
		passages: [
			"Users in the atmosphere can take their accounts around to many different apps. It's the same account, with the same presence! Atmospheric groups work the same way. It's the same group across many different apps."
		]
	},
	{
		title: 'The Atproto Spaces Alpha is Live',
		by: 'Daniel Holmgren',
		year: 2026,
		path: '/blog/atproto-spaces-alpha',
		sentences: [
			'A space can have a single record in it with minimal overhead or scale up to a billion records.',
			'Apart from the space itself, things should feel familiar.',
			"It's important to remember that spaces give you access control not confidentiality.",
			'Explore spaces and the kinds of applications you can build with them.',
			'Report issues where you find them.'
		],
		passages: []
	},
	{
		title: 'Taking AT to the IETF',
		by: 'AT Protocol Team',
		year: 2025,
		path: '/blog/taking-at-to-the-ietf',
		sentences: [
			'The IETF has an open, consensus-driven process that anyone can participate in.',
			"Take a look at what we've submitted and see what you think.",
			"We'd love to connect with folks who are interested in this work."
		],
		passages: [
			"We want AT to have a neutral long-term home, and the IETF seems like a natural fit for several reasons. It's the home of many internet protocols that you know and use every day: HTTP, TLS, SMTP, OAuth, WebSockets, and many others."
		]
	},
	{
		title: 'PLC Read Replicas',
		by: 'David Buchanan',
		year: 2026,
		path: '/blog/plc-replicas',
		sentences: [
			'But what if your adversary is the PLC directory itself?',
			'This number will go up slowly over time.'
		],
		passages: []
	}
];

/** Every sentence there is to type, wherever it is from. */
export const SENTENCES: readonly string[] = SOURCES.flatMap((source) => source.sentences);

/** Every passage, with where it is from. */
export const PASSAGES: readonly { text: string; source: Source }[] = SOURCES.flatMap((source) =>
	source.passages.map((text) => ({ text, source }))
);

/** One of `list` at random, whatever the die says. */
const one = <T>(list: readonly T[], random: () => number): T =>
	list[Math.min(list.length - 1, Math.floor(random() * list.length))];

/**
 * Sentences at random, until there are `count` words of them or more. None
 * comes up that is in `used`, the ones this run has had already, until they
 * have all been used, and then they start again.
 */
export function pickSentences(
	count: number,
	random: () => number = Math.random,
	used: readonly string[] = []
): string[] {
	const out: string[] = [];
	let left = SENTENCES.filter((sentence) => !used.includes(sentence));
	for (let words = 0; words < count;) {
		if (!left.length) left = [...SENTENCES];
		const pick = one(left, random);
		left = left.filter((sentence) => sentence !== pick);
		out.push(pick);
		words += pick.split(' ').length;
	}
	return out;
}

/** A passage at random, but not `last`, the text of the one before. */
export const pickPassage = (random: () => number = Math.random, last?: string) =>
	one(
		PASSAGES.filter((passage) => passage.text !== last),
		random
	);
