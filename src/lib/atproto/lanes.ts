/** Work on a list a few at a time: reading many members' servers without asking them all at once. */

/** How many members' servers are read at once. Each is somewhere of its own, so none of them is asked for much. */
export const LANES = 8;

/** Run `work` on each item, `width` at a time, in order. Done when all of it is; `work` meets its own failures. */
export async function lanes<T>(
	items: readonly T[],
	work: (item: T) => Promise<unknown>,
	width = LANES
): Promise<void> {
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(width, items.length) }, async () => {
			while (next < items.length) await work(items[next++]);
		})
	);
}
