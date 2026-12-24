#!/usr/bin/env node
/**
 * Writes src/lib/talk/emojiList.ts: every emoji the pickers offer
 * (src/lib/talk/EmojiPicker.svelte), in groups, each with its name and the
 * words it is found by.
 *
 *   npm run emoji                            fetch the data from npm, and write the file
 *   npm run emoji -- path/to/emojibase-data  from an unpacked copy of the package
 *
 * The emoji, their order, their names and most of the words are Unicode's
 * (its list of recommended emoji and CLDR's annotations), as Emojibase packs
 * them: https://emojibase.dev. The names are CLDR's British ones, and the
 * American names are kept as words, so "lift" and "elevator" both find 🛗.
 * The package is 50 MB, for every language, so it is fetched when this is run
 * and is not one of the site's dependencies.
 *
 * What is written here by hand is what people call an emoji that Unicode's
 * words leave out (ALSO and WORDS, below).
 *
 * Every emoji is in the list once, without its skin tones, which can still be
 * typed or pasted into a picker's box. The newest ones are in it before most
 * devices can draw them: a picker leaves out what the browser it is in can't
 * show (`offered` in src/lib/talk/emoji.ts).
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, wordsOf, type GroupId } from '../src/lib/talk/emoji.ts';

/** The package's version, which follows Unicode's: 18.0.0 has the emoji of Emoji 18. */
const VERSION = '18.0.0';

const OUT = fileURLToPath(new URL('../src/lib/talk/emojiList.ts', import.meta.url));

/** Unicode's number for each of the picker's groups. It has one more, 2, for the skin tones and hair by themselves. */
const NUMBER: Record<GroupId, number> = {
	faces: 0,
	people: 1,
	nature: 3,
	food: 4,
	travel: 5,
	fun: 6,
	things: 7,
	signs: 8,
	flags: 9
};

/**
 * What else an emoji is called. A search for one of these puts the emoji
 * first, as its own name does. More than one is parted by a semicolon.
 */
const ALSO: Record<string, string> = {
	'😄': 'smile',
	'😁': 'grin',
	'😆': 'laugh',
	'🤣': 'rofl',
	'😂': 'laugh; laughing; lol; joy',
	'🙂': 'smile',
	'😊': 'smile',
	'😇': 'angel',
	'🥰': 'love',
	'🤩': 'star struck',
	'😘': 'kiss',
	'😛': 'tongue',
	'🤪': 'crazy',
	'🤗': 'hug',
	'🤫': 'secret; shush; quiet',
	'🫡': 'salute',
	'🙄': 'eye roll',
	'😬': 'yikes; awkward',
	'🤒': 'sick',
	'🤮': 'vomit',
	'😵': 'dizzy',
	'🤯': 'mind blown',
	'🥳': 'party; celebrate',
	'😎': 'cool; sunglasses',
	'😮': 'wow; surprised',
	'😲': 'shocked',
	'😳': 'embarrassed',
	'😨': 'scared',
	'😢': 'sad; cry',
	'😭': 'sob; crying',
	'😱': 'scream',
	'😡': 'mad',
	'💀': 'dead; lmao',
	'🤖': 'bot',
	'❤️': 'heart; love',
	'💯': '100; perfect',
	'👋': 'wave; hello; hi; bye',
	'✋': 'stop; high five',
	'👌': 'perfect',
	'🤌': "chef's kiss",
	'✌️': 'peace',
	'🤞': 'luck; good luck',
	'🤘': 'rock on; metal',
	'👍': 'like; yes',
	'👎': 'dislike; no',
	'👊': 'punch; fist bump',
	'👏': 'clap; applause',
	'🙌': 'hooray',
	'🙏': 'pray; please; thanks',
	'🤷': 'shrug; dunno',
	'🤦': 'facepalm',
	'🙇': 'bow',
	'💃': 'dance',
	'🌸': 'flower',
	'🍂': 'leaves; autumn; fall',
	'☕': 'coffee; tea',
	'🍵': 'tea',
	'🧋': 'boba',
	'🍜': 'noodles; ramen',
	'🎂': 'cake',
	'🍰': 'cake',
	'🍾': 'champagne',
	'🥂': 'cheers; toast',
	'🌎': 'earth; world; globe',
	'🌊': 'ocean; sea',
	'🌙': 'moon; night',
	'☀️': 'sunny',
	'🌧️': 'rain',
	'⚡': 'lightning; zap',
	'🏠': 'home',
	'🛸': 'UFO',
	'🎉': 'party; tada; celebrate',
	'🏆': 'win',
	'🥇': 'gold; first',
	'🥈': 'silver; second',
	'🥉': 'bronze; third',
	'🎨': 'art',
	'💻': 'computer',
	'💡': 'idea',
	'📌': 'pin',
	'📈': 'chart',
	'🎵': 'music',
	'🎧': 'headphones; music',
	'💰': 'money',
	'🧪': 'lab',
	'🛠️': 'tools',
	'✅': 'tick; check; done; yes',
	'❌': 'cross; no; wrong',
	'❗': 'exclamation',
	'❓': 'question',
	'➕': 'add'
};

/** Words that find an emoji, beside Unicode's. */
const WORDS: Record<string, string> = {
	'😅': 'relief phew',
	'🙃': 'silly',
	'😜': 'silly',
	'🤑': 'rich',
	'😑': 'blank',
	'😒': 'side eye',
	'🤠': 'yeehaw',
	'🧐': 'curious inspect',
	'🥹': 'touched',
	'😱': 'shock',
	'😫': 'exhausted',
	'😤': 'huff',
	'🤝': 'agree',
	'👍': 'agree',
	'🤏': 'pinch tiny',
	'🤞': 'hope',
	'☝️': 'one',
	'🫵': 'point',
	'👀': 'watching',
	'🗣️': 'shout',
	'🧘': 'meditate calm',
	'📣': 'call summon',
	'🕹️': 'arcade',
	'🎹': 'keys',
	'🎬': 'film',
	'📝': 'note',
	'💸': 'flying',
	'🚀': 'ship',
	'🌶️': 'spicy',
	'⛈️': 'storm',
	'🌱': 'grow',
	'🍀': 'luck',
	'🐌': 'slow',
	'🐢': 'slow'
};

/** From this version on, the file says which one an emoji came in. Whatever runs the site has the ones before. */
const SAID_FROM = 12;

type Entry = {
	emoji: string;
	label: string;
	hexcode: string;
	version: number;
	tags?: string[];
	group?: number;
};

const read = (dir: string, path: string): Entry[] =>
	JSON.parse(readFileSync(join(dir, path), 'utf8'));

/** The package, unpacked in a folder of its own, for as long as `use` takes. */
function withPackage(use: (dir: string) => void) {
	const given = process.argv[2];
	if (given) return use(resolve(given));
	const dir = mkdtempSync(join(tmpdir(), 'emojibase-'));
	try {
		const [{ filename }] = JSON.parse(
			execFileSync('npm', ['pack', `emojibase-data@${VERSION}`, '--json', '--silent'], {
				cwd: dir,
				encoding: 'utf8',
				// On Windows npm is a script, which only a shell runs.
				shell: process.platform === 'win32'
			})
		);
		execFileSync('tar', ['-xzf', filename], { cwd: dir });
		use(join(dir, 'package'));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

withPackage((dir) => {
	const british = read(dir, 'en-gb/data.json');
	const american = new Map(read(dir, 'en/data.json').map((e) => [e.hexcode, e]));
	const listed = new Set<string>();

	const line = (e: Entry): string => {
		const us = american.get(e.hexcode);
		const names = [e.label, ...(ALSO[e.emoji]?.split(';').map((name) => name.trim()) ?? [])];
		const said = new Set(names.flatMap(wordsOf));
		const words = new Set(
			[...(e.tags ?? []), us?.label ?? '', ...(us?.tags ?? []), WORDS[e.emoji] ?? '']
				.flatMap(wordsOf)
				.filter((word) => !said.has(word))
		);
		const parts = [e.emoji, names.join(';'), [...words].join(' ')];
		if (e.version >= SAID_FROM) parts.push(String(e.version));
		if (parts.some((part) => /[|`\\\n]|\$\{/.test(part))) throw new Error(`Can't write ${e.emoji}`);
		listed.add(e.emoji);
		return parts.join('|');
	};

	const groups = GROUPS.map(({ id }) => {
		const lines = british.filter((e) => e.group === NUMBER[id]).map(line);
		return `\t${id}: \`\n${lines.join('\n')}\n\``;
	});
	for (const emoji of [...Object.keys(ALSO), ...Object.keys(WORDS)]) {
		if (!listed.has(emoji)) throw new Error(`${emoji} has words here, but is not in the list`);
	}

	writeFileSync(
		OUT,
		`/**
 * Every emoji the pickers offer, made by scripts/build-emoji.ts from
 * emojibase-data ${VERSION}. Don't edit it here: change the script and run
 * \`npm run emoji\`.
 *
 * A line is an emoji, its names, the words it is also found by and, for the
 * newer ones, the version of Emoji it came in. ./emoji.ts reads them, and
 * ./emojiLoad.ts fetches this file when a picker first opens.
 *
 * Emojibase is MIT, copyright (c) Miles Johnson. The names and words are from
 * Unicode's CLDR, copyright (c) Unicode, Inc., under the Unicode License v3:
 * https://www.unicode.org/license.txt
 */

import type { Written } from './emoji.ts';

export const LIST: Written = {
${groups.join(',\n')}
};
`
	);
	console.log(`Wrote ${listed.size} emoji to ${OUT}`);
});
