/**
 * Copies Rainshare's kit into the site: src/lib/rainshare/kit.js, from a
 * checkout of Rainshare (https://github.com/atpota-to/rainshare) where
 * `npm run build:kit` has been run. It is the same code rainshare.dev runs,
 * so asks posted here, the brief a helper's agent gets, and the checks run
 * on an ask's words all match what rainshare.dev does. Its types are in
 * kit.d.ts beside it, written by hand: add to them when the site uses
 * something new.
 *
 *   node scripts/vendor-rainshare-kit.mjs [path to the Rainshare checkout]
 *
 * The path defaults to ../rainshare.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const from = resolve(process.argv[2] ?? '../rainshare', 'kit/rainshare-kit.js');
const to = resolve('src/lib/rainshare/kit.js');
const kit = readFileSync(from, 'utf8');
const version = kit.match(/KIT_VERSION = "([^"]+)"/)?.[1];
if (!version) throw new Error(`${from} does not look like Rainshare's kit`);
writeFileSync(
	to,
	`// @ts-nocheck\n// Rainshare's kit, version ${version}, copied from Rainshare by\n// scripts/vendor-rainshare-kit.mjs. Do not edit it here: change Rainshare's\n// core/kit.js, run \`npm run build:kit\` there, and copy it again.\n\n${kit}`
);
console.log(`Copied Rainshare's kit ${version} to ${to}`);
