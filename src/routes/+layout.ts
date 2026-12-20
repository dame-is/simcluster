// Every page is a static shell that draws itself in the browser: what the
// rooms show lives in the visitor's own browser for now (see src/lib/data),
// so there is nothing for a server to render.
export const prerender = true;
export const ssr = false;
