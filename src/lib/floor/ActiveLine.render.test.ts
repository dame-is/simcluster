import { render } from 'svelte/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { Pulse } from '#lib/simcluster/client.ts';
import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
import ActiveLine from './ActiveLine.svelte';

const pulse = (over: Partial<Pulse> = {}): Pulse => ({
	at: Date.parse('2026-12-22T00:51:00Z'),
	minutes: 30,
	active: 166,
	members: 568,
	fresh: true,
	communities: {},
	...over
});

/** The line as the page would first draw it, with the count as it is given. */
function drawn(value: Pulse | null, error: string | null = null): string {
	clusterPulse.value = value;
	clusterPulse.error = error;
	return render(ActiveLine).body;
}

afterEach(() => {
	clusterPulse.value = null;
	clusterPulse.error = null;
	clusterPulse.day = null;
	clusterPulse.dayError = null;
});

describe('ActiveLine', () => {
	it('says how many are active, with the whole of it for a screen reader', () => {
		const body = drawn(pulse());
		expect(body).toContain('data-state="live"');
		expect(body).toMatch(/<strong[^>]*>.*166.*<\/strong>\s*active/s);
		expect(body).toContain(
			'166 of the cluster’s 568 accounts active on Bluesky in the last 30 minutes'
		);
		expect(body).not.toContain('behind');
	});

	it('has bones where the count and the line will be, until the first count comes', () => {
		const body = drawn(null);
		expect(body).toContain('data-state="reading"');
		expect(body.match(/class="bone/g)).toHaveLength(2);
		expect(body).toContain('Counting who is active in the cluster');
		expect(body).not.toContain('<strong');
	});

	it('has a bone for the line while the day is on its way, and none once reading the day has failed', () => {
		expect(drawn(pulse()).match(/class="bone/g)).toHaveLength(1);
		clusterPulse.dayError = 'The count over the past day didn’t load.';
		const body = drawn(pulse());
		expect(body).not.toContain('class="bone');
		expect(body).not.toContain('class="spark');
		expect(body).toContain('166');
	});

	it('says a stale count may be behind', () => {
		const body = drawn(pulse({ fresh: false }));
		expect(body).toContain('data-state="stale"');
		expect(body).toContain('minutes, which may be behind');
	});

	it('says when a count is from, once reading it again has failed', () => {
		const body = drawn(pulse(), 'The count of who is active didn’t load.');
		expect(body).toContain('data-state="behind"');
		expect(body).toMatch(/minutes, as of \d/);
	});

	it('draws nothing when the count couldn’t be read at all, so the button keeps to its one line', () => {
		const body = drawn(null, 'The count of who is active didn’t load.');
		expect(body).not.toContain('class="active');
		expect(body).not.toContain('bone');
	});
});
