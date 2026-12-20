/**
 * The CID a record will have once it is written: the hash of its DAG-CBOR
 * encoding, worked out here the way a PDS works it out. A thread is written
 * in one batch, and each post after the first has to name the one before it
 * by URI and CID before either exists, so the CIDs are made here first.
 * Bluesky's app writes threads the same way.
 *
 * `fixtures/records.json` holds real posts as their servers return them, and
 * cid.test.ts checks this gives the same CIDs.
 */

import { cidForLex } from '@atproto/lex-cbor';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';

/** The CID of a record given as JSON, with blobs as `{ $type: 'blob', ref: { $link } }`. */
export async function cidFor(record: unknown): Promise<string> {
	const cid = await cidForLex(jsonToLex(record as JsonValue));
	return cid.toString();
}
