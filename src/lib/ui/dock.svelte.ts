import type { Snippet } from 'svelte';

/**
 * The tools a page has put on the dock. On a phone the dock carries a strip for
 * whatever the page is worked with, so that it is in reach of a thumb and not
 * at the top of the page. A page fills it with DockTools.svelte; Header.svelte
 * draws it.
 */
export const dock = $state<{ tools: Snippet | null; label: string }>({ tools: null, label: '' });
