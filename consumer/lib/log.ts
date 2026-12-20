/** Lines on stdout with the time in front, which is what journald and `docker logs` want. */

export type Log = {
	debug: (line: string) => void;
	info: (line: string) => void;
	warn: (line: string) => void;
	error: (line: string) => void;
};

const LEVELS = ['debug', 'info', 'warn', 'error'] as const;

export function makeLog(level = 'info'): Log {
	const least = Math.max(0, LEVELS.indexOf(level as (typeof LEVELS)[number]));
	const line = (at: number, name: string) => (text: string) => {
		if (at < least) return;
		const out = `${new Date().toISOString()} ${name.padEnd(5)} ${text}`;
		if (at >= 2) console.error(out);
		else console.log(out);
	};
	return {
		debug: line(0, 'debug'),
		info: line(1, 'info'),
		warn: line(2, 'warn'),
		error: line(3, 'error')
	};
}

/** A log that keeps nothing, for tests. */
export const quiet: Log = { debug() {}, info() {}, warn() {}, error() {} };
