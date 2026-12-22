import { expect, it, vi } from 'vitest';

/** Which tracks BridgeBeats is asked about, with the read itself stood in for. */

const getRecord = vi.hoisted(() => vi.fn());
vi.mock('./read.ts', () => ({ getRecord }));

import { bridged, wantBridges } from './bridge.svelte.ts';

it('asks about a track once a visit, whether or not it was answered', async () => {
	getRecord.mockRejectedValueOnce(new Error('503')).mockResolvedValue(null);
	wantBridges(['USCGH1936387', 'GBUM71029604']);
	await vi.waitFor(() => expect(bridged.get('GBUM71029604')).toBeNull());
	wantBridges(['USCGH1936387', 'GBUM71029604']);
	expect(getRecord).toHaveBeenCalledTimes(2);
	expect(bridged.has('USCGH1936387')).toBe(false);
});
