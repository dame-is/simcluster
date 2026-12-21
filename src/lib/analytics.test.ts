import { describe, expect, it } from 'vitest';
import { forCounting } from './analytics.ts';

const ORIGIN = 'https://simcluster.net';
const view = (path: string) => ({ type: 'pageview' as const, url: `${ORIGIN}${path}` });

describe('forCounting', () => {
	it('sends a page as it is', () => {
		expect(forCounting(view('/chat'))).toEqual(view('/chat'));
		expect(forCounting(view('/forum?thread=abc'))).toEqual(view('/forum?thread=abc'));
	});

	it('leaves the fragment out', () => {
		expect(forCounting(view('/forum?thread=abc#reply-1'))).toEqual(view('/forum?thread=abc'));
		expect(forCounting(view('/map#'))).toEqual(view('/map'));
	});

	it('sends nothing for the page a sign-in comes back to', () => {
		expect(forCounting(view('/oauth/callback#state=s&iss=https%3A%2F%2Fpds&code=c'))).toBeNull();
		expect(forCounting(view('/oauth/callback?error=access_denied'))).toBeNull();
	});
});
