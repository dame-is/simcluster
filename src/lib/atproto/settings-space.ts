/**
 * A person's settings, kept in their own account: a personal space of the
 * site's settings type (`net.simcluster.settings`, key `self`), with one
 * record in it (`net.simcluster.preferences`, key `self`). A personal space
 * is readable by its owner, and by apps they let in, and by no one else
 * (https://atproto.com/guides/spaces-data). Their host can read it, as it
 * can everything it keeps for them: it is private, not encrypted.
 *
 * Everything here goes to the person's own server, with their session, so
 * no space credential is ever needed. The space is made the first time
 * something is saved, not when they sign in: someone who never changes a
 * setting has nothing written for them.
 *
 * Loaded only for someone signed in, so the space library is not part of
 * what every visitor downloads.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { personalspace, SpaceClient } from '@atproto/lex-space';
import * as net from '#lib/lexicons/net.ts';
import { recordOf, type Prefs } from '#lib/settings/prefs.ts';
import { PREFERENCES, settingsSpace } from './config.ts';
import { refusalOf } from './xrpc.ts';

type Space = SpaceClient<typeof net.simcluster.settings.main>;
type Agent = { did: OAuthSession['did']; fetchHandler: OAuthSession['fetchHandler'] };
type AnyRecord = Parameters<SpaceClient['putRecord']>[0];

/** What the space answers when there is nothing in it to read yet. */
const NOTHING_YET = new Set(['SpaceNotFound', 'RecordNotFound']);

export class SettingsSpace {
	readonly did: OAuthSession['did'];
	#agent: Agent;
	#space: Space;

	constructor(session: Pick<OAuthSession, 'did' | 'fetchHandler'>) {
		this.did = session.did;
		this.#agent = {
			did: session.did,
			fetchHandler: (path, init) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(net.simcluster.settings.main, settingsSpace(this.did), {
			agent: this.#agent
		});
	}

	/** The record as it stands, or null when nothing has been chosen yet (no space, or nothing in it). */
	async read(): Promise<Record<string, unknown> | null> {
		try {
			const { body } = await this.#space.getRecord(PREFERENCES, 'self');
			const value = body.value as unknown;
			return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
		} catch (e) {
			if (NOTHING_YET.has(refusalOf(e).error ?? '')) return null;
			throw e;
		}
	}

	/**
	 * Put these choices over what the account already holds, read fresh, so
	 * that another device's change to something else is not undone. The
	 * space is made the first time. Gives back the record as written.
	 */
	async write(patch: Prefs, now = Date.now()): Promise<Record<string, unknown>> {
		const record = recordOf(await this.read(), patch, now);
		try {
			await this.#space.putRecord(record as AnyRecord, 'self');
		} catch (e) {
			if (refusalOf(e).error !== 'SpaceNotFound') throw e;
			await this.#make();
			await this.#space.putRecord(record as AnyRecord, 'self');
		}
		return record;
	}

	/** Make the space: personal, so that only its owner (and apps they let in) can read it. */
	async #make() {
		try {
			this.#space = await SpaceClient.createSpace(this.#agent, net.simcluster.settings.main, {
				policy: personalspace.policy.$build({})
			});
		} catch (e) {
			// Another of their devices made it a moment ago: it is there now either way.
			if (refusalOf(e).error !== 'SpaceAlreadyExists') throw e;
		}
	}
}
