/*
 * The mark's outlines, worked out off the page's own thread: a worker that
 * src/lib/ui/elsewhere.ts starts, the first the site has besides its service
 * worker. It is sent where a mark's accounts are and sends back the three
 * paths src/lib/ui/outlines.ts makes of them, under the number the request
 * came with. One worker answers every mark on the page, one request at a
 * time.
 */
import { outlines } from './outlines.ts';
import type { Answer, Request } from './elsewhere.ts';

addEventListener('message', (event: MessageEvent<Request>) => {
	const { id, X, Y, W, reach, step } = event.data;
	const answer: Answer = { id, paths: outlines(X, Y, W, reach, step) };
	postMessage(answer);
});
