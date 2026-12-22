// Every page is a static shell that draws itself in the browser: signing in
// and every read and write happen there (docs/atproto.md), so there is
// nothing for a server to render.
export const prerender = true;
export const ssr = false;
