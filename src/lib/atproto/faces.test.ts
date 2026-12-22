import { describe, expect, it, vi } from 'vitest';
import { didDocUrl, faceFromProfile, pdsOf } from './faces.ts';

vi.mock('./account.svelte.ts', () => ({ account: { status: 'in' } }));
vi.mock('./servers.ts', () => ({ serverOf: async () => 'https://pds.example' }));

const { faceFor, wantFaces } = await import('./faces.svelte.ts');

const DID = 'did:plc:abqp36iodrdpajuied3h3spq';
const PDS = 'https://pds.example';
const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';

describe('didDocUrl', () => {
	it('finds where a DID is published', () => {
		expect(didDocUrl(DID)).toBe(`https://plc.directory/${DID}`);
		expect(didDocUrl('did:web:example.com')).toBe('https://example.com/.well-known/did.json');
		expect(didDocUrl('did:web:example.com:user:alice')).toBe(
			'https://example.com/user/alice/did.json'
		);
	});

	it('does not make addresses out of anything else', () => {
		expect(didDocUrl('did:plc:short')).toBeNull();
		expect(didDocUrl('did:web:evil.com%2Fpath')).toBeNull();
		expect(didDocUrl('did:key:z6Mk')).toBeNull();
		expect(didDocUrl('https://example.com')).toBeNull();
	});
});

describe('pdsOf', () => {
	it('reads the account’s server from its document', () => {
		const doc = {
			service: [
				{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: `${PDS}/` }
			]
		};
		expect(pdsOf(doc)).toBe(PDS);
	});

	it('refuses a server that is not https, or none', () => {
		expect(
			pdsOf({ service: [{ id: '#atproto_pds', serviceEndpoint: 'http://pds.example' }] })
		).toBe(null);
		expect(pdsOf({ service: [] })).toBeNull();
		expect(pdsOf(null)).toBeNull();
	});
});

describe('faceFromProfile', () => {
	const avatar = { $type: 'blob', ref: { $link: CID }, mimeType: 'image/jpeg', size: 1000 };

	it('takes the name and picture', () => {
		expect(faceFromProfile(PDS, DID, { displayName: '  Ada  ', avatar })).toEqual({
			name: 'Ada',
			avatar: `${PDS}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=${CID}`,
			photo: `${PDS}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=${CID}`
		});
	});

	it('marks the face of someone who asks not to be shown signed out', () => {
		const url = `${PDS}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=${CID}`;
		expect(
			faceFromProfile(PDS, DID, {
				displayName: 'Ada',
				avatar,
				labels: { values: [{ val: '!no-unauthenticated' }] }
			})
		).toEqual({ name: 'Ada', avatar: url, photo: url, signedInOnly: true });
	});

	it('leaves out a picture it cannot trust', () => {
		expect(
			faceFromProfile(PDS, DID, { avatar: { ...avatar, ref: { $link: 'x&did=evil' } } })
		).toEqual({});
		expect(faceFromProfile(PDS, DID, { avatar: { ...avatar, mimeType: 'text/html' } })).toEqual({});
		expect(faceFromProfile(PDS, DID, null)).toEqual({});
	});
});

describe('showing faces', () => {
	it('shows the ones read within a moment of each other together', async () => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', async (url: string) => {
			const did = new URL(url).searchParams.get('repo');
			// The second server takes a little longer.
			if (did === 'did:plc:bo') await new Promise((resolve) => setTimeout(resolve, 50));
			return Response.json({ value: { displayName: did } });
		});
		const name = (did: string) => faceFor(did)?.name;
		wantFaces(['did:plc:ada', 'did:plc:bo']);
		await vi.advanceTimersByTimeAsync(60);
		expect([name('did:plc:ada'), name('did:plc:bo')]).toEqual([undefined, undefined]);
		await vi.advanceTimersByTimeAsync(60);
		expect([name('did:plc:ada'), name('did:plc:bo')]).toEqual(['did:plc:ada', 'did:plc:bo']);
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
});
