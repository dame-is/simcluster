import { untrack } from 'svelte';
import { QUICK, still } from './motion.ts';

/**
 * What a dialog shows, kept for as long as it takes to close. A dialog that
 * is put away goes on being drawn while it fades (`dialog.drop` in
 * src/motion.css), and if what is in it went at once, the box would empty
 * and shrink before it had gone.
 *
 * `kept(() => value)` is the value while there is one, and the last one it
 * had for a moment after (the quick length, which is how long leaving
 * takes). Opened again in that moment, it is the new value at once.
 *
 * Call it while a component is being set up, as with any effect.
 */
export function kept<T>(
	get: () => T | null | undefined,
	after = QUICK
): { readonly current: T | null } {
	let last = $state.raw<T | null>(null);

	$effect.pre(() => {
		const now = get();
		if (now != null) {
			last = now;
			return;
		}
		if (untrack(() => last) === null) return;
		// Where less motion is asked for, the dialog is gone at once, and so is what it held.
		if (still()) {
			last = null;
			return;
		}
		const timer = setTimeout(() => (last = null), after);
		return () => clearTimeout(timer);
	});

	return {
		get current() {
			return get() ?? last;
		}
	};
}
