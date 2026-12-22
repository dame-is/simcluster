import { beforeEach, expect, it, vi } from 'vitest';
import { player } from './player.svelte.ts';
import type { PlyrTrack } from './plyr.ts';

/**
 * What the player tells the system's own controls, with the browser's audio
 * element stood in for by one that sends the same events in the same order.
 */

class FakeAudio extends EventTarget {
	paused = true;
	currentTime = 0;
	duration = 60;
	src = '';
	#send = (...names: string[]) => names.forEach((name) => this.dispatchEvent(new Event(name)));
	async play() {
		if (!this.paused) return;
		this.paused = false;
		this.#send('play', 'playing', 'timeupdate');
	}
	pause() {
		if (this.paused) return;
		this.paused = true;
		this.#send('timeupdate', 'pause');
	}
	end() {
		this.paused = true;
		this.#send('timeupdate', 'pause', 'ended');
	}
	getAttribute = () => this.src;
	removeAttribute() {}
	load() {}
}

const audio = new FakeAudio();
const actions = new Map<string, () => void>();
const mediaSession = {
	metadata: null,
	playbackState: 'none',
	setActionHandler: (action: string, handler: () => void) => actions.set(action, handler),
	setPositionState() {}
};
vi.stubGlobal('Audio', function () {
	return audio;
});
vi.stubGlobal('navigator', { mediaSession });

const track = { uri: 'at://one', title: 'One', artist: 'Ann', audio: '/one.mp3' } as PlyrTrack;

beforeEach(() => {
	player.close();
	player.play(track);
});

it('says it is paused after a pause on the page, and the system’s pause leaves it so', () => {
	expect(mediaSession.playbackState).toBe('playing');
	player.toggle();
	expect(mediaSession.playbackState).toBe('paused');
	actions.get('pause')!();
	expect(player.playing).toBe(false);
	actions.get('play')!();
	expect(player.playing).toBe(true);
	actions.get('play')!();
	expect(player.playing).toBe(true);
});

it('says it is paused when the last track ends, and nothing once it is closed', () => {
	audio.end();
	expect(mediaSession.playbackState).toBe('paused');
	player.close();
	audio.dispatchEvent(new Event('pause'));
	expect(mediaSession.playbackState).toBe('none');
});
