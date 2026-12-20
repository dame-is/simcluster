/**
 * The Map's panel on a phone, where it sits under the map and starts shut
 * on every visit, so the map has the screen. Two things bring it up: the
 * Panel button, and a pick (an account, a pair or a community), which the
 * panel describes. Dropping the pick puts away a panel the pick brought up,
 * and leaves one that was asked for.
 *
 * A wide window's panel is another matter: it starts open, and closing it
 * is kept in the browser (src/lib/ui/panel.svelte.ts).
 */

/** Why the panel is up: asked for with the button, or brought up by a pick. Null while it is shut. */
export type PanelWhy = 'asked' | 'picked' | null;

/** The Panel button: up if it is shut, shut if it is up, whatever brought it up. */
export const panelToggled = (why: PanelWhy): PanelWhy => (why ? null : 'asked');

/** A pick made, changed (`picked` true) or dropped (false). */
export const panelPicked = (why: PanelWhy, picked: boolean): PanelWhy =>
	picked ? (why ?? 'picked') : why === 'picked' ? null : why;
