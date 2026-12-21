/**
 * Which failures to reach a person's server are safe to try again. Server
 * only. Adapted from anisota-cocoon's lib/retriable-errors.js (MIT).
 *
 * Only failures to open the connection at all. Then the request never left
 * this server, and trying again can't send a write twice.
 *
 * Left out on purpose, and they must stay out: a timeout waiting for the
 * answer (UND_ERR_HEADERS_TIMEOUT, UND_ERR_BODY_TIMEOUT) or a connection
 * that broke partway (ECONNRESET, UND_ERR_SOCKET). Any of those can happen
 * after their server took the write, and trying again would post twice.
 */

const CONNECT_CODES = new Set([
	'UND_ERR_CONNECT_TIMEOUT',
	'ECONNREFUSED',
	'ENOTFOUND',
	'EAI_AGAIN'
]);

function codeOf(error: unknown): string | undefined {
	if (!error || typeof error !== 'object') return undefined;
	const e = error as { code?: unknown; cause?: { code?: unknown } };
	if (typeof e.code === 'string') return e.code;
	if (e.cause && typeof e.cause.code === 'string') return e.cause.code;
	return undefined;
}

export function isRetriableConnectError(error: unknown): boolean {
	const code = codeOf(error);
	if (code && CONNECT_CODES.has(code)) return true;
	// undici sometimes puts the code only in the message.
	const message = error instanceof Error ? error.message : '';
	return [...CONNECT_CODES].some((one) => message.includes(one));
}
