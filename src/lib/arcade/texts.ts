/**
 * What Typing speed gives people to type, other than its common words
 * (typing.ts): sentences for Sentences and No mistakes, and passages for
 * Passage. All of it is from books out of copyright, word for word as
 * Project Gutenberg has them, old spellings (to-day) included. Italics,
 * which Gutenberg writes in capitals, are in small letters here, and a
 * sentence that was half of a longer one starts with a capital.
 *
 * A line is in here only if every character of it is on an ordinary
 * keyboard: straight quotes, no dashes longer than a hyphen, no accents.
 * texts.test.ts holds the list to that.
 *
 * The books are only needed on the game's own page, so nothing the rest of
 * the site loads should import this file.
 */

export type Book = {
	title: string;
	author: string;
	/** The year on the title page of the first edition. */
	year: number;
	sentences: readonly string[];
	passages: readonly string[];
};

export const BOOKS: readonly Book[] = [
	{
		title: 'Alice’s Adventures in Wonderland',
		author: 'Lewis Carroll',
		year: 1865,
		sentences: [
			'Oh, how I wish I could shut up like a telescope!',
			'So she set to work, and very soon finished off the cake.',
			"But if I'm not the same, the next question is, Who in the world am I?",
			'This speech caused a remarkable sensation among the party.',
			'There ought to be a book written about me, that there ought!',
			'This was not an encouraging opening for a conversation.',
			'Do you think I can listen all day to such stuff?',
			'This time Alice waited patiently until it chose to speak again.',
			"I'm never sure what I'm going to be, from one minute to another!",
			'The cook threw a frying-pan after her as she went out, but it just missed her.',
			"Now I growl when I'm pleased, and wag my tail when I'm angry.",
			"But it's no use going back to yesterday, because I was a different person then.",
			'The Knave did so, very carefully, with one foot.',
			'One of the jurors had a pencil that squeaked.',
			'Here the other guinea-pig cheered, and was suppressed.'
		],
		passages: [
			"How queer everything is to-day! And yesterday things went on just as usual. I wonder if I've been changed in the night? Let me think: was I the same when I got up this morning? I almost think I can remember feeling a little different.",
			'The next thing was to eat the comfits: this caused some noise and confusion, as the large birds complained that they could not taste theirs, and the small ones choked and had to be patted on the back. However, it was over at last, and they sat down again in a ring, and begged the Mouse to tell them something more.',
			"There was certainly too much of it in the air. Even the Duchess sneezed occasionally; and as for the baby, it was sneezing and howling alternately without a moment's pause. The only things in the kitchen that did not sneeze, were the cook, and a large cat which was sitting on the hearth and grinning from ear to ear."
		]
	},
	{
		title: 'Moby-Dick',
		author: 'Herman Melville',
		year: 1851,
		sentences: [
			'I love to sail forbidden seas, and land on barbarous coasts.',
			'It is not down in any map; true places never are.',
			"I know not all that may be coming, but be it what it will, I'll go to it laughing.",
			'And at first, this sort of thing is unpleasant enough.',
			"Here, tossed about by the sea, the beginner feels about as cosy as he would standing on a bull's horns.",
			'Boat and crew sat motionless on the sea.',
			'This is the Pequod, bound round the world!',
			'The boat now flew through the boiling water like a shark all fins.',
			'All sorts of men in one kind of world, you see.',
			"Go for the locksmith, there's one about a mile from here.",
			'And this, good friends, is ambergris, worth a gold guinea an ounce to any druggist.',
			'I think we had best have a new line altogether.',
			'Time itself now held long breaths with keen suspense.',
			'On the second day, a sail drew near, nearer, and picked me up at last.',
			'There is more sand there than you would use in twenty years as a substitute for blotting paper.'
		],
		passages: [
			"There are certain queer times and occasions in this strange mixed affair we call life when a man takes this whole universe for a vast practical joke, though the wit thereof he but dimly discerns, and more than suspects that the joke is at nobody's expense but his own.",
			'Fishiest of all fishy places was the Try Pots, which well deserved its name; for the pots there were always boiling chowders. Chowder for breakfast, and chowder for dinner, and chowder for supper, till you began to look for fish-bones coming through your clothes.',
			'Wet, drenched through, and shivering cold, despairing of ship or boat, we lifted up our eyes as the dawn came on. The mist still spread over the sea, the empty lantern lay crushed in the bottom of the boat. Suddenly Queequeg started to his feet, hollowing his hand to his ear. We all heard a faint creaking, as of ropes and yards hitherto muffled by the storm.'
		]
	},
	{
		title: 'Emma',
		author: 'Jane Austen',
		year: 1816,
		sentences: [
			'Nobody is healthy in London, nobody can be.',
			'Nothing was wanting but to be happy when they got there.',
			'One half of the world cannot understand the pleasures of the other.',
			'If I loved you less, I might be able to talk about it more.',
			'She listened, and found it well worth listening to.',
			'I know the danger of indulging such speculations.',
			'I should not like a man who is so soon discomposed by a hot morning.',
			'It inspired little more than an animating curiosity.',
			'But I live out of the world, and am often astonished at what I hear.',
			'In this age of literature, such collections on a very grand scale are not uncommon.',
			'A large party secures its own amusement.',
			'It was all right, all open, all equal.',
			'I cannot really change for the better.',
			'The longer she considered it, the greater was her sense of its expediency.',
			'At last it was all settled, even to the destination of the parcel.'
		],
		passages: [
			'Emma Woodhouse, handsome, clever, and rich, with a comfortable home and happy disposition, seemed to unite some of the best blessings of existence; and had lived nearly twenty-one years in the world with very little to distress or vex her.',
			"I do not know a more luxurious state, sir, than sitting at one's ease to be entertained a whole evening by two such young women; sometimes with music and sometimes with conversation. I am sure Miss Fairfax must have found the evening pleasant, Emma.",
			'Seldom, very seldom, does complete truth belong to any human disclosure; seldom can it happen that something is not a little disguised, or a little mistaken; but where, as in this case, though the conduct is mistaken, the feelings are not, it may not be very material.'
		]
	},
	{
		title: 'Persuasion',
		author: 'Jane Austen',
		year: 1818,
		sentences: [
			'Husbands and wives generally understand when opposition will be vain.',
			"I have not seen him since seven o'clock.",
			'He would go, though I told him how ill I was.',
			'Suppose I were to be seized of a sudden in some dreadful way, and not able to ring the bell!',
			'You are never sure of a good impression being durable; everybody may sway it.',
			'I wonder whereabouts they will upset to-day.',
			'She seemed to be in the middle of some eager speech.',
			'She had some feelings which she was ashamed to investigate.',
			'They were too much like joy, senseless joy!',
			'There are several odd-looking men walking about here, who, I am told, are sailors.',
			'We none of us expect to be in smooth water all our days.',
			'You need not tell her so, but I thought her dress hideous the other night.',
			'He seems to have a calm decided temper, not at all open to dangerous impressions.',
			'Anything was possible, anything might be defied rather than suspense.'
		],
		passages: [
			"Vanity was the beginning and the end of Sir Walter Elliot's character; vanity of person and of situation. He had been remarkably handsome in his youth; and, at fifty-four, was still a very fine man. Few women could think more of their personal appearance than he did, nor could the valet of any new made lord be more delighted with the place he held in society.",
			'We are always meeting with some old friend or other; the streets full of them every morning; sure to have plenty of chat; and then we get away from them all, and shut ourselves in our lodgings, and draw in our chairs, and are snug as if we were at Kellynch, ay, or as we used to be even at North Yarmouth and Deal.',
			'You pierce my soul. I am half agony, half hope. Tell me not that I am too late, that such precious feelings are gone for ever. I offer myself to you again with a heart even more your own than when you almost broke it, eight years and a half ago.'
		]
	},
	{
		title: 'The Adventures of Tom Sawyer',
		author: 'Mark Twain',
		year: 1876,
		sentences: [
			'The old lady whirled round, and snatched her skirts out of danger.',
			'He was not the Model Boy of the village.',
			'Tom said to himself that it was not such a hollow world, after all.',
			'The boys all hated him, he was so good.',
			'The old lady sank down into a chair and laughed a little, then cried a little, then did both together.',
			'Does a boy get a chance to whitewash a fence every day?',
			'Huckleberry Finn was there, with his dead cat.',
			'The birds were fairly rioting by this time.',
			'By and by attention ceased from him, and the accustomed school murmur rose upon the dull air once more.',
			'When she cautiously faced around again, a peach lay before her.',
			'Yes, it was settled; his career was determined.',
			'His name even went into immortal print, for the village paper magnified him.',
			'Six hundred dollars was money enough to make half a dozen boys rich!',
			'Then it occurred to him that the great adventure itself must be a dream!',
			"Eleven o'clock came, and the tavern lights were put out; darkness everywhere, now."
		],
		passages: [
			'Clods were handy and the air was full of them in a twinkling. They raged around Sid like a hail-storm; and before Aunt Polly could collect her surprised faculties and sally to the rescue, six or seven clods had taken personal effect, and Tom was over the fence and gone. There was a gate, but as a general thing he was too crowded for time to make use of it.',
			'Then they began to lay their plans. Joe was for being a hermit, and living on crusts in a remote cave, and dying, some time, of cold and want and grief; but after listening to Tom, he conceded that there were some conspicuous advantages about a life of crime, and so he consented to be a pirate.',
			'They sat in the shadow waiting. It was a lonely place, and an hour made solemn by old traditions. Spirits whispered in the rustling leaves, ghosts lurked in the murky nooks, the deep baying of a hound floated up out of the distance, an owl answered with his sepulchral note.'
		]
	},
	{
		title: 'The Man Who Was Thursday',
		author: 'G. K. Chesterton',
		year: 1908,
		sentences: [
			'Syme tasted it, and found it particularly good.',
			'It was one of those quite arbitrary emotions, like jumping off a cliff or falling in love.',
			'First of all, what is it really all about?',
			'All the time there was a smell of lilac all round him.',
			'He gave two long whistles, and a hansom came rattling down the road.',
			'He had not seen it literally because it was too large to see.',
			'The snow-flakes tormented him like a swarm of silver bees.',
			"I don't mind being the policeman that might have been.",
			'In that place they dined and slept, both very thoroughly.',
			'When I met him I was in a frivolous mood, and I disliked him so much that I resolved to imitate him.',
			'The inside of the wood was full of shattered sunlight and shaken shadows.',
			'The adventures may be mad, but the adventurer must be sane.',
			'The poor have sometimes objected to being governed badly; the rich have always objected to being governed at all.',
			'There were a thousand other such objects, however.'
		],
		passages: [
			'We see everything from behind, and it looks brutal. That is not a tree, but the back of a tree. That is not a cloud, but the back of a cloud. Cannot you see that everything is stooping and hiding a face?',
			'But although its pretensions to be an intellectual centre were a little vague, its pretensions to be a pleasant place were quite indisputable. The stranger who looked for the first time at the quaint red houses could only think how very oddly shaped the people must be who could fit in to them.',
			'He did not for the moment ask any questions of detail; he only knew the happy and silly fact that this shadow, which had pursued him with an intolerable oppression of peril, was only the shadow of a friend trying to catch him up. He knew simultaneously that he was a fool and a free man.'
		]
	},
	{
		title: 'The Wisdom of Father Brown',
		author: 'G. K. Chesterton',
		year: 1914,
		sentences: [
			"His poetry was as straightforward as anyone else's prose.",
			'The first to sit up was the little priest, who scratched his head with a face of foolish wonder.',
			'Armagnac, by way of a change, had two beards; one sticking out from each corner of his emphatic chin.',
			'You talk as if a miser on Monday were always a spendthrift on Tuesday.',
			"And I think I'm on the track of a story that will make trouble.",
			'In the grey distance the big bandstand of a watering-place stood up like a giant mushroom with six legs.',
			'They walked on through some streets in silence.',
			'He had realized suddenly that he could do without them.',
			'I really do believe in those things if I believe in anything.',
			"The cook might well be careworn, for cookery was the Major's hobby.",
			'He was the more puzzling because he did not seem to want any lunch.',
			'In the dim garden behind them a distant voice was heard calling out brief directions.'
		],
		passages: [
			'I doubt the whole story, though it has been acted before my face. I doubt every sight that my eyes have seen since morning. There is something in this business quite different from the ordinary police mystery where one man is more or less lying and the other man more or less telling the truth.',
			"Flambeau had no weapon, but his large brown hands were resting on the end of the long iron seat. His shoulders abruptly altered their shape, and he heaved the whole huge thing high over his head, like a headsman's axe about to fall.",
			'Dust and other discolouring matter shook upwards as he did so; but Father Brown never observed his own appearance, whatever else he observed. He remained thus for a measurable period, as if engaged in some mysterious prayers. Then he came out again, with some ashes on his hair, and walked unconcernedly away.'
		]
	}
];

/** Every sentence there is to type, whichever book it is from. */
export const SENTENCES: readonly string[] = BOOKS.flatMap((book) => book.sentences);

/** Every passage, with the book it is from. */
export const PASSAGES: readonly { text: string; book: Book }[] = BOOKS.flatMap((book) =>
	book.passages.map((text) => ({ text, book }))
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
