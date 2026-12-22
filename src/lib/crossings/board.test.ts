import { afterEach, describe, expect, it, vi } from 'vitest';
import { boardReader, leaders, parseBoard, readBoard, BoardError, sidesOf } from './board.ts';

/** A board as the test database sent it (consumer/sql/test_crossings.sql), trimmed. */
const SAMPLE = {
	at: '2026-12-20T18:36:44.084065+00:00',
	fresh: false,
	season: {
		id: 's1',
		name: 'Season 1',
		week: 2,
		state: 'on',
		teams: { A: 1, B: 3, C: 1 },
		weeks: 4,
		bridges: [
			{ fresh: 0, pairs: 1, weeks: [1, 0, 0, 0], border: 'AB', planks: 1, target: 10 },
			{ fresh: 0, pairs: 0, weeks: [0, 0, 0, 0], border: 'AC', planks: 0, target: null },
			{ fresh: 0, pairs: 0, weeks: [0, 0, 0, 0], border: 'BC', planks: 0, target: 6 }
		],
		ends_at: '2027-01-04T18:00:00+00:00',
		through: '2026-12-20T18:32:02.32628+00:00',
		turnout: [
			{ week: 1, crossed: { A: 1, B: 1, C: 0 } },
			{ week: 2, crossed: { A: 1, B: 1, C: 0 } }
		],
		starts_at: '2026-12-07T18:00:00+00:00'
	},
	seasons: [
		{
			id: 's1',
			name: 'Season 1',
			ends_at: '2027-01-04T18:00:00+00:00',
			starts_at: '2026-12-07T18:00:00+00:00'
		}
	]
};

describe('parseBoard', () => {
	it('reads the board the database sends', () => {
		const board = parseBoard(SAMPLE)!;
		expect(board.at).toBe(Date.parse('2026-12-20T18:36:44.084Z'));
		expect(board.season?.state).toBe('on');
		expect(board.season?.startsAt).toBe(Date.parse('2026-12-07T18:00:00Z'));
		expect(board.season?.bridges.map((b) => `${b.border}=${b.planks}/${b.target}`)).toEqual([
			'AB=1/10',
			'AC=0/null',
			'BC=0/6'
		]);
		expect(board.season?.turnout[1]).toEqual({ week: 2, crossed: { A: 1, B: 1, C: 0 } });
		expect(board.seasons).toHaveLength(1);
	});

	it('reads a board with no season yet', () => {
		const board = parseBoard({ at: SAMPLE.at, fresh: true, seasons: [], season: null });
		expect(board).toEqual({ at: Date.parse(SAMPLE.at), fresh: true, seasons: [], season: null });
	});

	it('reads a season nothing has been counted for', () => {
		const board = parseBoard({ ...SAMPLE, season: { ...SAMPLE.season, through: null } });
		expect(board?.season?.through).toBeNull();
	});

	it('treats a target that is not a positive number as none', () => {
		const bridges = SAMPLE.season.bridges.map((b) => ({ ...b, target: 0 }));
		const board = parseBoard({ ...SAMPLE, season: { ...SAMPLE.season, bridges } });
		expect(board?.season?.bridges.every((b) => b.target === null)).toBe(true);
	});

	it('refuses what is not a board', () => {
		expect(parseBoard(null)).toBeNull();
		expect(parseBoard({ ...SAMPLE, at: 'soon' })).toBeNull();
		expect(parseBoard({ ...SAMPLE, season: { ...SAMPLE.season, state: 'paused' } })).toBeNull();
		expect(
			parseBoard({ ...SAMPLE, season: { ...SAMPLE.season, teams: { A: 1, B: 2 } } })
		).toBeNull();
		const bridges = [{ ...SAMPLE.season.bridges[0], border: 'AD' }];
		expect(parseBoard({ ...SAMPLE, season: { ...SAMPLE.season, bridges } })).toBeNull();
	});
});

const connection = { url: 'https://example.supabase.co', key: 'sb_publishable_x' };

describe('readBoard', () => {
	afterEach(() => vi.restoreAllMocks());

	it('calls the public function with the public key', async () => {
		let asked: { url: string; init: RequestInit } | null = null;
		const get = (async (url: string, init: RequestInit) => {
			asked = { url, init };
			return new Response(JSON.stringify(SAMPLE), { status: 200 });
		}) as unknown as typeof fetch;
		const board = await readBoard(connection, 's1', get);
		expect(board.season?.id).toBe('s1');
		expect(asked!.url).toBe('https://example.supabase.co/rest/v1/rpc/crossings_board');
		const headers = asked!.init.headers as Record<string, string>;
		expect(headers.apikey).toBe('sb_publishable_x');
		expect(headers['Content-Profile']).toBe('simcluster');
		expect(headers.Authorization).toBeUndefined();
		expect(JSON.parse(asked!.init.body as string)).toEqual({ p_season: 's1' });
	});

	it('says what went wrong', async () => {
		const down = (async () => {
			throw new TypeError('offline');
		}) as unknown as typeof fetch;
		await expect(readBoard(connection, null, down)).rejects.toBeInstanceOf(BoardError);
		const missing = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
		await expect(readBoard(connection, null, missing)).rejects.toMatchObject({ status: 404 });
		const odd = (async () => new Response('{"at":1}', { status: 200 })) as unknown as typeof fetch;
		await expect(readBoard(connection, null, odd)).rejects.toThrow(/does not understand/);
	});

	it('gives up after 20 seconds on a request that is never answered', async () => {
		const wait = new AbortController();
		const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(wait.signal);
		const never = ((_: string, init?: RequestInit) =>
			new Promise((_, reject) =>
				init?.signal?.addEventListener('abort', () => reject(new Error('timed out')))
			)) as unknown as typeof fetch;
		const reading = readBoard(connection, null, never);
		wait.abort();
		await expect(reading).rejects.toThrow('could not be reached');
		expect(timeout).toHaveBeenCalledWith(20_000);
	});
});

describe('boardReader', () => {
	/** A reader whose requests are answered by hand, and what it has shown and said. */
	function reader() {
		const answers: ((res: Response) => void)[] = [];
		const seen: (string | undefined)[] = [];
		const read = boardReader(
			connection,
			(board) => seen.push(board.season?.name),
			(error) => seen.push((error as Error).message),
			(() => new Promise((answer) => answers.push(answer))) as unknown as typeof fetch
		);
		const board = (name: string) =>
			Response.json({ ...SAMPLE, season: { ...SAMPLE.season, name } });
		return { answers, seen, read, board };
	}

	it('drops an older answer that comes after a newer one', async () => {
		const { answers, seen, read, board } = reader();
		const reads = [read(), read()];
		answers[1](board('newer'));
		await reads[1];
		answers[0](board('older'));
		await reads[0];
		expect(seen).toEqual(['newer']);
	});

	it('says nothing of an older read that fails while a newer one is out', async () => {
		const { answers, seen, read, board } = reader();
		const reads = [read(), read()];
		answers[0](new Response(null, { status: 503 }));
		await reads[0];
		answers[1](board('newer'));
		await reads[1];
		expect(seen).toEqual(['newer']);
	});

	it('shows an older board when the newer read brings none, whichever ends first', async () => {
		const down = () => new Response(null, { status: 503 });
		const late = reader();
		const reads = [late.read(), late.read()];
		late.answers[1](down());
		await reads[1];
		late.answers[0](late.board('older'));
		await reads[0];
		expect(late.seen).toEqual(['The board answered 503.', 'older']);

		const early = reader();
		const again = [early.read(), early.read()];
		early.answers[0](early.board('older'));
		await again[0];
		early.answers[1](down());
		await again[1];
		expect(early.seen).toEqual(['older', 'The board answered 503.']);
	});

	it('hands over each read that had the last word', async () => {
		const { answers, seen, read, board } = reader();
		const first = read();
		answers[0](board('one'));
		await first;
		const second = read();
		answers[1](new Response(null, { status: 503 }));
		await second;
		expect(seen).toEqual(['one', 'The board answered 503.']);
	});
});

describe('leaders', () => {
	it('picks the highest share, not the highest count', () => {
		expect(leaders({ A: 10, B: 20, C: 6 }, { A: 20, B: 100, C: 10 })).toEqual(['C']);
	});

	it('shares a tie and has no leader in an empty week', () => {
		expect(leaders({ A: 1, B: 2, C: 0 }, { A: 2, B: 4, C: 5 })).toEqual(['A', 'B']);
		expect(leaders({ A: 0, B: 0, C: 0 }, { A: 2, B: 4, C: 5 })).toEqual([]);
	});
});

describe('borders', () => {
	it('names the two teams either side', () => {
		expect(sidesOf('BC')).toEqual(['B', 'C']);
	});
});
