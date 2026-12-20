/** The icebreaker questions, and which one is up today. */

export type Prompt = { id: string; text: string };

/** The icebreaker questions, in the order they come up. */
export const PROMPTS: Prompt[] = [
	{ id: 'rabbit-hole', text: 'What is the last rabbit hole you fell down?' },
	{ id: 'first-online', text: 'What was the first place online that felt like yours?' },
	{
		id: 'small-tool',
		text: 'What small tool or app do you use every day that few people know about?'
	},
	{ id: 'changed-mind', text: 'What did you change your mind about recently?' },
	{ id: 'make', text: 'What are you making right now, however small?' },
	{ id: 'follow', text: 'Who is an account you would tell everyone here to follow, and why?' },
	{ id: 'weird-skill', text: 'What is a skill you have that never comes up?' },
	{ id: 'place', text: 'Where do you do your best thinking?' },
	{ id: 'comfort', text: 'What do you put on when you need comfort: a film, an album, a game?' },
	{ id: 'build-here', text: 'If you could add one room to this site, what would it be?' },
	{ id: 'learned', text: 'What is something you learned from someone in the simcluster?' },
	{ id: 'unpopular', text: 'What is a harmless opinion you will defend to the end?' }
];

const DAY = 86_400_000;

/** Today's question: one a day, in order, round again when they run out. Days turn over at local midnight. */
export function promptOfDay(now: number): Prompt {
	const local = now - new Date(now).getTimezoneOffset() * 60_000;
	return PROMPTS[Math.floor(local / DAY) % PROMPTS.length];
}

export const promptById = (id: string): Prompt | undefined => PROMPTS.find((p) => p.id === id);
