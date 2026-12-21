import { describe, expect, it } from 'vitest';
import {
	APPVIEW_AUDIENCE,
	GROUP,
	GROUP_METHODS,
	HOST_AUDIENCE,
	HOST_METHODS,
	MOD_METHODS,
	RAINSHARE,
	ROOMS_SPACE,
	settingsSpace,
	TANGLED_WRITE
} from '#lib/atproto/config.ts';
import {
	checkCall,
	RELAYED_REQUEST_HEADERS,
	RELAYED_RESPONSE_HEADERS,
	type Call
} from './proxy.ts';

const ME = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' as const;

function call(nsid: string, more: Partial<Call> = {}): Call {
	return { nsid, method: 'GET', query: new URLSearchParams(), proxy: null, did: ME, ...more };
}

const body = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer;

describe('the proxy', () => {
	it('passes on the site’s own calls to the person’s server', () => {
		expect(checkCall(call('com.atproto.repo.getRecord'))).toBeNull();
		expect(checkCall(call('com.atproto.repo.createRecord', { method: 'POST' }))).toBeNull();
		expect(checkCall(call('com.atproto.repo.uploadBlob', { method: 'POST' }))).toBeNull();
		expect(checkCall(call('com.atproto.space.listRepoOps'))).toBeNull();
		expect(checkCall(call('com.atproto.space.putRecord', { method: 'POST' }))).toBeNull();
	});

	it('refuses methods the site doesn’t call, and names that aren’t methods', () => {
		for (const nsid of [
			'com.atproto.server.deleteAccount',
			'com.atproto.identity.updateHandle',
			'com.atproto.repo.importRepo',
			'toString',
			'constructor'
		]) {
			expect(checkCall(call(nsid, { method: 'POST' }))?.status, nsid).toBeGreaterThanOrEqual(400);
		}
		for (const nsid of ['../evil', 'com.atproto/repo.getRecord', 'https://evil.example/x', '']) {
			expect(checkCall(call(nsid))?.code, nsid).toBe('INVALID_NSID');
		}
	});

	it('takes each method only with its own HTTP method', () => {
		expect(checkCall(call('com.atproto.repo.createRecord'))?.status).toBe(405);
		expect(checkCall(call('com.atproto.repo.getRecord', { method: 'POST' }))?.status).toBe(405);
		expect(checkCall(call('com.atproto.repo.getRecord', { method: 'DELETE' }))?.status).toBe(405);
	});

	it('sends AppView reads to Bluesky’s AppView and nowhere else', () => {
		const read = 'app.bsky.feed.getPosts';
		expect(checkCall(call(read, { proxy: APPVIEW_AUDIENCE }))).toBeNull();
		expect(checkCall(call(read))?.code).toBe('INVALID_PROXY_TARGET');
		expect(checkCall(call(read, { proxy: 'did:web:evil.example#bsky_appview' }))?.code).toBe(
			'INVALID_PROXY_TARGET'
		);
		expect(checkCall(call('com.atproto.repo.getRecord', { proxy: APPVIEW_AUDIENCE }))?.code).toBe(
			'INVALID_PROXY_TARGET'
		);
		expect(
			checkCall(call('app.bsky.actor.getPreferences', { proxy: APPVIEW_AUDIENCE }))?.code
		).toBe('METHOD_NOT_ALLOWED');
	});

	it('mints service-auth tokens only for the group host’s methods and Tangled', () => {
		const auth = (aud: string, lxm: string) =>
			checkCall(
				call('com.atproto.server.getServiceAuth', {
					query: new URLSearchParams({ aud, lxm, exp: '1' })
				})
			);
		for (const lxm of [
			...Object.values(HOST_METHODS),
			...Object.values(GROUP_METHODS),
			MOD_METHODS.submitReport
		]) {
			expect(auth(HOST_AUDIENCE, lxm), lxm).toBeNull();
		}
		expect(auth('did:web:knot.example.com', TANGLED_WRITE)).toBeNull();
		expect(auth('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb', TANGLED_WRITE)).toBeNull();
		expect(auth(HOST_AUDIENCE, MOD_METHODS.updateSubject)?.code).toBe('SERVICE_AUTH_NOT_ALLOWED');
		expect(auth('did:web:evil.example', HOST_METHODS.getGroup)?.code).toBe(
			'SERVICE_AUTH_NOT_ALLOWED'
		);
		expect(auth('did:web:knot.example.com#svc', TANGLED_WRITE)?.code).toBe(
			'SERVICE_AUTH_NOT_ALLOWED'
		);
		expect(auth(HOST_AUDIENCE, '')?.code).toBe('SERVICE_AUTH_NOT_ALLOWED');
	});

	it('asks for delegation tokens only for the site’s spaces and the person’s settings', () => {
		const token = (space: string) =>
			checkCall(
				call('com.atproto.space.getDelegationToken', { query: new URLSearchParams({ space }) })
			);
		expect(token(ROOMS_SPACE)).toBeNull();
		expect(token(RAINSHARE.space)).toBeNull();
		expect(token(settingsSpace(ME))).toBeNull();
		expect(token(settingsSpace('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'))?.code).toBe(
			'SPACE_NOT_ALLOWED'
		);
		expect(token(`at:space/${GROUP.did}/org.atgrp.members/self`)?.code).toBe('SPACE_NOT_ALLOWED');
	});

	it('makes only the settings space', () => {
		const make = (value: unknown) =>
			checkCall(call('com.atproto.space.createSpace', { method: 'POST', body: body(value) }));
		expect(make({ spaceType: 'net.simcluster.settings', skey: 'self' })).toBeNull();
		expect(make({ spaceType: 'com.example.other' })?.code).toBe('SPACE_NOT_ALLOWED');
		expect(
			checkCall(call('com.atproto.space.createSpace', { method: 'POST', body: new ArrayBuffer(3) }))
				?.code
		).toBe('SPACE_NOT_ALLOWED');
	});

	it('passes the MAC headers lex-space checks both ways', () => {
		expect(RELAYED_REQUEST_HEADERS).toContain('accept-signature');
		for (const name of ['signature', 'Signature-Input', 'atproto-space-record', 'content-type']) {
			expect(RELAYED_RESPONSE_HEADERS.test(name), name).toBe(true);
		}
		for (const name of ['set-cookie', 'content-encoding', 'content-length', 'dpop-nonce-x']) {
			expect(RELAYED_RESPONSE_HEADERS.test(name), name).toBe(false);
		}
	});
});
