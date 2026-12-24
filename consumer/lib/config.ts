/**
 * Settings, from the environment. Only the first two are needed; the rest
 * have defaults. consumer/.env.example lists them all.
 */

import { fileURLToPath } from 'node:url';
import { readCollections } from './collections.ts';
import { HOSTS } from './jetstream.ts';
import type { Sender } from './dm/chat.ts';
import { didOrNull } from './parse.ts';
import { checkVapidKeys, type VapidKeys } from './push/webpush.ts';

export type Config = {
	/** The Data API's address: SUPABASE_URL + /rest/v1, or SUPABASE_REST_URL as given (a local PostgREST). */
	restUrl: string;
	/** The service role key (legacy JWT) or a secret key (sb_secret_…). */
	key: string;
	schema: string;
	hosts: string[];
	/** The collections kept: names, or prefixes ending in .* (collections.ts). */
	collections: string[];
	/** The labeler whose labels say who is in the cluster. */
	labeler: string;
	/** Where the saved graph is, for the accounts' communities. */
	graphFile: string;
	/** An account outside the cluster goes in orbit when at least this many members follow it. */
	orbitMin: number;
	/** The UTC hour the daily read of follows and blocks starts. */
	reconcileHour: number;
	/** With no stored cursor, how far back the stream starts (Jetstream keeps about 36 hours). */
	startHours: number;
	/** How many days of records the first backfill reads. */
	backfillDays: number;
	/** Accounts read at once by the backfill and the daily read. */
	concurrency: number;
	appview: string;
	plc: string;
	logLevel: string;
	/** The site's VAPID keys, for push notifications, or null when they aren't set (docs/push.md). */
	vapid: VapidKeys | null;
	/** Who runs the sender, as push services are told: a mailto: or https: address. */
	vapidSubject: string;
	/** The account Bluesky messages come from, or null when it isn't set (docs/messages.md). */
	sender: Sender | null;
	/** The accounts whose announcements are pushed: ANNOUNCERS in src/lib/atproto/config.ts. */
	announcers: string[];
};

const DEFAULT_LABELER = 'did:plc:oz2totnf4oo4sj3n7yxvot57'; // mods.ver.ooo
/** The site's announcers. src/lib/atproto/config.ts has the same list; consumer/lib/push/push.test.ts keeps them the same. */
export const DEFAULT_ANNOUNCERS = ['did:plc:gq4fo3u6tqzzdkjlwzpb23tj']; // dame.is
const DEFAULT_VAPID_SUBJECT = 'https://github.com/dame-is/simcluster';
const DEFAULT_GRAPH = fileURLToPath(new URL('../../static/graph/simcluster.json', import.meta.url));

function number(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
	const raw = env[name];
	if (raw === undefined || raw === '') return fallback;
	const n = Number(raw);
	if (!Number.isFinite(n)) throw new Error(`${name} should be a number, not ${raw}`);
	return n;
}

/** The VAPID keys, if both are set; a pair that doesn't fit stops the consumer, rather than sending what no browser can read. */
function vapidOf(env: NodeJS.ProcessEnv): VapidKeys | null {
	const publicKey = env.VAPID_PUBLIC_KEY?.trim();
	const privateKey = env.VAPID_PRIVATE_KEY?.trim();
	if (!publicKey && !privateKey) return null;
	if (!publicKey || !privateKey)
		throw new Error('Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither.');
	const problem = checkVapidKeys({ publicKey, privateKey });
	if (problem) throw new Error(problem);
	return { publicKey, privateKey };
}

/** The account Bluesky messages come from, if both halves are set. */
function senderOf(env: NodeJS.ProcessEnv): Sender | null {
	const did = env.DM_DID?.trim();
	const password = env.DM_APP_PASSWORD?.trim();
	if (!did && !password) return null;
	if (!did || !password) throw new Error('Set both DM_DID and DM_APP_PASSWORD, or neither.');
	if (!didOrNull(did)) throw new Error('DM_DID should be a DID (did:plc:…), not a handle.');
	return { did, password };
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
	const url = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
	const rest = env.SUPABASE_REST_URL?.trim().replace(/\/+$/, '');
	const key = (env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY)?.trim();
	if (!rest && !url)
		throw new Error('Set SUPABASE_URL (or SUPABASE_REST_URL for a local PostgREST).');
	if (!key) throw new Error('Set SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).');
	return {
		restUrl: rest || `${url}/rest/v1`,
		key,
		schema: env.SIMCLUSTER_SCHEMA?.trim() || 'simcluster',
		hosts:
			env.JETSTREAM_HOSTS?.split(',')
				.map((h) => h.trim())
				.filter(Boolean) ?? HOSTS,
		collections: readCollections(env.COLLECTIONS),
		labeler: env.LABELER_DID?.trim() || DEFAULT_LABELER,
		graphFile: env.GRAPH_FILE?.trim() || DEFAULT_GRAPH,
		orbitMin: number(env, 'ORBIT_MIN', 50),
		reconcileHour: number(env, 'RECONCILE_HOUR_UTC', 4),
		startHours: number(env, 'START_HOURS_BACK', 36),
		backfillDays: number(env, 'BACKFILL_DAYS', 7),
		concurrency: number(env, 'CONCURRENCY', 8),
		appview: env.APPVIEW_URL?.trim().replace(/\/+$/, '') || 'https://public.api.bsky.app',
		plc: env.PLC_URL?.trim().replace(/\/+$/, '') || 'https://plc.directory',
		logLevel: env.LOG_LEVEL?.trim() || 'info',
		vapid: vapidOf(env),
		vapidSubject: env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT,
		sender: senderOf(env),
		announcers:
			env.ANNOUNCERS?.split(',')
				.map((d) => d.trim())
				.filter(Boolean) ?? DEFAULT_ANNOUNCERS
	};
}
