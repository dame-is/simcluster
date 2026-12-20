import type { Snippet } from 'svelte';

/**
 * The tools a page has put on the dock. On a phone the dock carries a strip
 * above its way-finding for whatever the page is worked with (the Map's
 * zoom and options, the Directory's search and filters), so that they are
 * in reach of a thumb and not at the top of the page. A page fills it with
 * DockTools.svelte; the bar draws it (Header.svelte).
 */
export const dock = $state<{ tools: Snippet | null; label: string }>({ tools: null, label: '' });
