/**
 * The simcluster consumer. consumer/README.md says how to set it up.
 *
 *   node --env-file=consumer/.env consumer/main.ts            run: the stream, the clock, the labeler, the daily read
 *   node --env-file=consumer/.env consumer/main.ts backfill   read every account's follows, blocks and last week's records now
 *   node --env-file=consumer/.env consumer/main.ts reconcile  read every account's follows and blocks now (the daily read)
 *   node --env-file=consumer/.env consumer/main.ts seed       write the saved graph's communities again (after it is rebuilt)
 *   node --env-file=consumer/.env consumer/main.ts labels     read the labeler in full now
 *   node --env-file=consumer/.env consumer/main.ts tick       do what the clock does, once
 *   node --env-file=consumer/.env consumer/main.ts status     print where the consumer is
 *   node consumer/main.ts vapid                                 make a VAPID key pair, for push notifications
 *
 * Needs Node 22.18 or newer (it runs TypeScript as it is) and nothing from npm.
 */

import { graphPass, rollUpBackfill } from './lib/backfill.ts';
import { readConfig } from './lib/config.ts';
import { Consumer, errorText, seed, VERSION } from './lib/consumer.ts';
import { makeLog } from './lib/log.ts';
import { labelerEndpoint, readLabels } from './lib/members.ts';
import { Store } from './lib/store.ts';
import { makeVapidKeys } from './lib/push/webpush.ts';

const command = process.argv[2] ?? 'run';

// Needs no settings: it only prints a new key pair (docs/push.md, "Setting it up").
if (command === 'vapid') {
	const keys = makeVapidKeys();
	console.log(
		`# consumer/.env\nVAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\n`
	);
	console.log(
		`# The site's build (Vercel: Project Settings, Environment Variables)\nPUBLIC_VAPID_KEY=${keys.publicKey}`
	);
	process.exit(0);
}

const config = readConfig();
const log = makeLog(config.logLevel);
const store = new Store({ restUrl: config.restUrl, key: config.key, schema: config.schema });

async function main() {
	switch (command) {
		case 'run': {
			log.info(`simcluster consumer ${VERSION}, writing to ${config.restUrl} (${config.schema})`);
			log.info(`keeping records in ${config.collections.join(', ')}`);
			const consumer = new Consumer(config, store, log);
			const stop = async (signal: string) => {
				log.info(`${signal}: stopping`);
				await consumer.stop();
				process.exit(0);
			};
			process.on('SIGINT', () => void stop('SIGINT'));
			process.on('SIGTERM', () => void stop('SIGTERM'));
			await consumer.run();
			return; // keeps running on its timers and sockets
		}
		case 'backfill': {
			await graphPass({ store, log, config, source: 'backfill' });
			await rollUpBackfill(store, log, config.backfillDays);
			break;
		}
		case 'reconcile':
			await graphPass({ store, log, config, source: 'reconcile' });
			break;
		case 'seed':
			await seed(store, log, config.graphFile);
			break;
		case 'labels': {
			const endpoint = await labelerEndpoint(config.labeler, config.plc);
			const read = await readLabels(endpoint, config.labeler, null);
			const out = await store.rpc('set_labels', {
				p_labels: read.labels,
				p_cursor: read.cursor,
				p_full: true
			});
			log.info(
				`labels: ${read.labels.length} member labels in ${read.pages} pages: ${JSON.stringify(out)}`
			);
			break;
		}
		case 'tick':
			log.info(`tick: ${JSON.stringify(await store.rpc('tick', {}))}`);
			log.info(`closeness: ${JSON.stringify(await store.rpc('closeness_tick', {}))}`);
			break;
		case 'status': {
			const [status] = await store.select('status?select=*');
			const pulse = await store.rpc('pulse', { p_minutes: 30, p_sample: 0 });
			console.log(JSON.stringify({ status, pulse }, null, 2));
			break;
		}
		default:
			console.error(
				`unknown command ${command}: run, backfill, reconcile, seed, labels, tick, status or vapid`
			);
			process.exit(2);
	}
	process.exit(0);
}

main().catch((e) => {
	log.error(errorText(e));
	process.exit(1);
});
