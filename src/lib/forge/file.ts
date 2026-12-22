/**
 * Filing an issue on the site's repository on Tangled, as the person.
 *
 * Tangled keeps a repository's issues in the repository's own account, on
 * its knot, not in the account of whoever wrote them. So the person's
 * server gives the site a token that says, for a minute, that a request
 * comes from them (service auth, addressed to the repository's DID), and
 * the knot takes the issue with that token and writes it as theirs. This is
 * what Tangled's own site does (web/src/lib/api/cob.ts in its code).
 *
 * Then a small record goes into the person's own account to say the issue
 * is theirs, as Tangled's site writes too. If that fails the issue still
 * stands. The permission for both is FILE_SCOPES (src/lib/atproto/config.ts).
 */

import { TANGLED_ATTESTATION, TANGLED_WRITE } from '#lib/atproto/config.ts';
import { own, remote, type Fetcher } from '#lib/atproto/xrpc.ts';
import { graphemes } from '#lib/data/text.ts';
import { partsOf, TICKET, type Issue, type Repo } from './tangled.ts';

/** How long a title may be, in characters a reader would count, as Tangled's lexicon says. */
export const TITLE_MAX = 256;
/** And the words under it. */
export const BODY_MAX = 65_536;

export type Draft = { title: string; body: string };

export function problemWith(draft: Draft): string | null {
	const title = draft.title.trim();
	if (!title) return 'Give it a title.';
	if (graphemes(title) > TITLE_MAX) return `The title is longer than ${TITLE_MAX} characters.`;
	if (graphemes(draft.body) > BODY_MAX) return 'That is more than an issue can hold.';
	return null;
}

/**
 * The issue's record, as Tangled's lexicon has it. The words under the title
 * are left out when there are none, since the knot refuses an empty body.
 */
export function ticketOf(draft: Draft, now = new Date()) {
	const title = draft.title.replace(/\s+/g, ' ').trim();
	const body = draft.body.replace(/\r\n/g, '\n').trim();
	return {
		$type: TICKET,
		title: { $type: 'org.tangled.markup.markdown#inline', text: title },
		...(body ? { body: { $type: 'org.tangled.markup.markdown', text: body } } : {}),
		state: 'open',
		createdAt: now.toISOString()
	};
}

/** A minute from now, in seconds: a token is wanted for one request. */
const soon = () => Math.floor(Date.now() / 1000) + 60;

/** File the issue. Answers with it as the room lists issues. */
export async function fileIssue(
	session: Fetcher & { did: string },
	repo: Repo,
	draft: Draft
): Promise<Issue> {
	const record = ticketOf(draft);
	const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
		query: { aud: repo.did, lxm: TANGLED_WRITE, exp: soon() }
	});
	const saved = await remote<{ uri: string; cid: string; 'x-tngl-change'?: string }>(
		`https://${repo.knot}`,
		TANGLED_WRITE,
		{ token, body: { repo: repo.did, collection: TICKET, record } }
	);
	const key = partsOf(saved.uri)?.key;
	if (!key) throw new Error('The knot answered without the issue’s address.');
	attest(session, saved).catch((e: unknown) =>
		console.warn('Tangled: the note that it is yours', e)
	);
	return {
		uri: saved.uri,
		cid: saved.cid,
		key,
		title: record.title.text,
		body: record.body?.text ?? '',
		state: 'open',
		author: session.did,
		createdAt: record.createdAt,
		comments: 0
	};
}

async function attest(
	session: Fetcher & { did: string },
	saved: { uri: string; cid: string; 'x-tngl-change'?: string }
) {
	const change = saved['x-tngl-change'];
	await own(session, 'com.atproto.repo.createRecord', {
		body: {
			repo: session.did,
			collection: TANGLED_ATTESTATION,
			record: {
				$type: TANGLED_ATTESTATION,
				subject: { uri: saved.uri, cid: saved.cid },
				...(typeof change === 'string' && /^[0-9a-f]{40,64}$/.test(change) ? { change } : {}),
				createdAt: new Date().toISOString()
			}
		}
	});
}
