import type { PlyrTrack } from './plyr.ts';

/**
 * The little player: plyr.fm tracks played here, in the browser, straight
 * from where each track's audio is kept (src/lib/listening/plyr.ts). There
 * is one for the whole visit, so a track keeps playing while the visitor
 * walks into another room; it shows itself along the foot of every page
 * while it has something to play (MiniPlayer.svelte).
 *
 * It plays a list: the tracks as the room showed them when one was pressed,
 * going on to the next when one ends and stopping after the last. The
 * system's own controls (a phone's lock screen, a keyboard's media keys)
 * work it too, through the Media Session API, where the browser has one.
 *
 * Nothing is written anywhere: listening here does not scrobble.
 */

class Player {
	queue = $state.raw<PlyrTrack[]>([]);
	index = $state(-1);
	/** Whether it is playing, as opposed to paused or stopped. */
	playing = $state(false);
	/** Whether it is waiting for audio. */
	waiting = $state(false);
	/** Where it is in the track, and how long the track is, in seconds. */
	time = $state(0);
	duration = $state(0);
	/** Why the track can't be played, in words, when it can't. */
	problem = $state<string | null>(null);

	readonly track = $derived(this.queue[this.index] ?? null);
	readonly hasNext = $derived(this.index >= 0 && this.index < this.queue.length - 1);
	readonly hasPrevious = $derived(this.index > 0);

	#audio: HTMLAudioElement | null = null;

	/** Play a track, from a list that goes on after it. Pressing the one that is playing pauses it. */
	play(track: PlyrTrack, list: readonly PlyrTrack[] = [track]) {
		if (this.track?.uri === track.uri) {
			this.toggle();
			return;
		}
		const queue = list.some((t) => t.uri === track.uri) ? [...list] : [track];
		this.queue = queue;
		this.#load(queue.findIndex((t) => t.uri === track.uri));
	}

	/** Whether this track is the one loaded. */
	isLoaded = (track: PlyrTrack) => this.track?.uri === track.uri;

	toggle() {
		const audio = this.#audio;
		if (!audio || !this.track) return;
		if (audio.paused) void this.#start();
		else audio.pause();
	}

	next() {
		if (this.hasNext) this.#load(this.index + 1);
	}

	/** Back to the start of the track, or to the one before when it has only just started. */
	previous() {
		const audio = this.#audio;
		if (audio && audio.currentTime > 4) {
			audio.currentTime = 0;
			return;
		}
		if (this.hasPrevious) this.#load(this.index - 1);
		else if (audio) audio.currentTime = 0;
	}

	seek(seconds: number) {
		const audio = this.#audio;
		if (!audio || !Number.isFinite(seconds)) return;
		audio.currentTime = Math.max(0, Math.min(seconds, this.duration || seconds));
		this.time = audio.currentTime;
	}

	/** Stop, and put the player away. */
	close() {
		const audio = this.#audio;
		if (audio) {
			audio.pause();
			audio.removeAttribute('src');
			audio.load();
		}
		this.queue = [];
		this.index = -1;
		this.playing = false;
		this.waiting = false;
		this.time = 0;
		this.duration = 0;
		this.problem = null;
		if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
			navigator.mediaSession.metadata = null;
			navigator.mediaSession.playbackState = 'none';
		}
	}

	#load(index: number) {
		const track = this.queue[index];
		if (!track) return;
		const audio = this.#element();
		this.index = index;
		this.problem = null;
		this.time = 0;
		this.duration = track.seconds ?? 0;
		audio.src = track.audio;
		this.#describe(track);
		void this.#start();
	}

	async #start() {
		const audio = this.#audio;
		if (!audio) return;
		try {
			await audio.play();
		} catch (error) {
			// A browser that wants a press first says NotAllowedError; anything else is the audio itself.
			if (error instanceof DOMException && error.name === 'AbortError') return;
			this.#setPlaying(false);
			if (!(error instanceof DOMException && error.name === 'NotAllowedError'))
				this.problem = 'This track can’t be played just now.';
		}
	}

	#element(): HTMLAudioElement {
		if (this.#audio) return this.#audio;
		const audio = new Audio();
		audio.preload = 'auto';
		audio.addEventListener('play', () => this.#setPlaying(true));
		audio.addEventListener('pause', () => this.#setPlaying(false));
		audio.addEventListener('waiting', () => (this.waiting = true));
		audio.addEventListener('playing', () => (this.waiting = false));
		audio.addEventListener('canplay', () => (this.waiting = false));
		audio.addEventListener('timeupdate', () => {
			this.time = audio.currentTime;
			this.#position();
		});
		audio.addEventListener('durationchange', () => {
			if (Number.isFinite(audio.duration) && audio.duration > 0) this.duration = audio.duration;
		});
		audio.addEventListener('ended', () => {
			if (this.hasNext) this.#load(this.index + 1);
			else this.#setPlaying(false);
		});
		audio.addEventListener('error', () => {
			if (!audio.getAttribute('src')) return;
			this.#setPlaying(false);
			this.waiting = false;
			this.problem = 'This track can’t be played just now.';
		});
		this.#audio = audio;
		this.#controls();
		return audio;
	}

	/** Note whether it is playing, here and for the system's controls, which `close` has already put away. */
	#setPlaying(playing: boolean) {
		this.playing = playing;
		if (this.track && typeof navigator !== 'undefined' && 'mediaSession' in navigator)
			navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
	}

	/** Tell the system what is playing, for its own controls. */
	#describe(track: PlyrTrack) {
		if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		try {
			navigator.mediaSession.metadata = new MediaMetadata({
				title: track.title,
				artist: track.artist,
				album: track.album ?? 'plyr.fm',
				artwork: track.image && !track.adult ? [{ src: track.image, sizes: '512x512' }] : []
			});
		} catch {
			// An older browser without MediaMetadata.
		}
	}

	#position() {
		if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		if (!this.duration || !('setPositionState' in navigator.mediaSession)) return;
		try {
			navigator.mediaSession.setPositionState({
				duration: this.duration,
				position: Math.min(this.time, this.duration),
				playbackRate: 1
			});
		} catch {
			// Some browsers refuse a position they think is out of range.
		}
	}

	#controls() {
		if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
		const set = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
			try {
				navigator.mediaSession.setActionHandler(action, handler);
			} catch {
				// Not every browser knows every action.
			}
		};
		set('play', () => {
			if (!this.playing) this.toggle();
		});
		set('pause', () => {
			if (this.playing) this.toggle();
		});
		set('nexttrack', () => this.next());
		set('previoustrack', () => this.previous());
		set('seekto', (details) => {
			if (typeof details.seekTime === 'number') this.seek(details.seekTime);
		});
	}
}

export const player = new Player();
