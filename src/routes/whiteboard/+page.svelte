<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { movedPath } from '#lib/rooms.ts';

	/**
	 * The whiteboard was a room of its own at /whiteboard before it went
	 * inside Create. A link from then comes here and is sent on, with what
	 * it asked for after the address.
	 */
	const to = movedPath(page.url.pathname) ?? '/create/whiteboard';
	void goto(`${to}${page.url.search}${page.url.hash}`, { replace: true });
</script>

<p class="muted">The whiteboard has moved into Create…</p>
