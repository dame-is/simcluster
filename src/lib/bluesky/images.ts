/**
 * Pictures for a post, made ready to upload. Every picture is drawn again
 * on a canvas and saved anew, which leaves behind what the file carried
 * besides the picture (a phone photo's location and camera, among other
 * things), turns it the right way up, makes it at most 2000 pixels on its
 * longer side, and keeps it under 1,000,000 bytes.
 *
 * A post's pictures may be up to 2,000,000 bytes in the current lexicon,
 * but servers still running the older one refuse anything over 1,000,000.
 * Bluesky shows pictures from its own copies, so an animated GIF shows as
 * its first frame there in any case; it is saved as one here.
 */

/** Pictures in one post: what `app.bsky.embed.images` holds. */
export const MAX_IMAGES = 4;
export const IMAGE_BYTES = 1_000_000;
export const IMAGE_SIDE = 2000;
/** Our own cap on a picture's description. The lexicon sets none. */
export const MAX_ALT = 2000;

export type Prepared = { blob: Blob; width: number; height: number };

/** A picture's size once its longer side is at most `side`, never made larger. */
export function fitWithin(width: number, height: number, side: number) {
	const scale = Math.min(1, side / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale))
	};
}

/** Kinds that may have see-through parts: tried as a PNG first, to keep them. */
const CLEAR = new Set(['image/png', 'image/gif', 'image/webp', 'image/avif']);

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
	return new Promise((done) => canvas.toBlob(done, type, quality));
}

/**
 * Draw `source` at each size in turn until a saved copy fits in `bytes`.
 * A PNG when `clear` and it fits; otherwise a JPEG on white, since a JPEG
 * has no see-through parts and would turn them black.
 */
async function draw(
	source: ImageBitmap,
	bytes: number,
	sides: readonly number[],
	clear: boolean
): Promise<Prepared | null> {
	for (const side of sides) {
		const { width, height } = fitWithin(source.width, source.height, side);
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d');
		if (!context) return null;
		if (clear) {
			context.drawImage(source, 0, 0, width, height);
			const png = await encode(canvas, 'image/png');
			if (png && png.size <= bytes) return { blob: png, width, height };
		}
		context.fillStyle = '#fff';
		context.fillRect(0, 0, width, height);
		context.drawImage(source, 0, 0, width, height);
		for (const quality of [0.9, 0.82, 0.72, 0.6]) {
			const jpeg = await encode(canvas, 'image/jpeg', quality);
			if (jpeg && jpeg.size <= bytes) return { blob: jpeg, width, height };
		}
	}
	return null;
}

async function decode(file: Blob): Promise<ImageBitmap> {
	try {
		// The default orientation, 'from-image', turns a photo the way its camera held it.
		return await createImageBitmap(file);
	} catch {
		throw new Error(
			file.type === 'image/heic' || file.type === 'image/heif'
				? 'This browser can’t read HEIC pictures. Try a JPEG or PNG.'
				: 'That picture couldn’t be read. Try a JPEG or PNG.'
		);
	}
}

/** A picture for a post, saved anew to fit (see above). Throws an Error in words. */
export async function prepareImage(file: Blob): Promise<Prepared> {
	if (!file.type.startsWith('image/')) throw new Error('Only pictures can go in a post here.');
	const bitmap = await decode(file);
	try {
		const out = await draw(
			bitmap,
			IMAGE_BYTES,
			[IMAGE_SIDE, 1600, 1200, 900],
			CLEAR.has(file.type)
		);
		if (!out) throw new Error('That picture couldn’t be made small enough to post.');
		return out;
	} finally {
		bitmap.close();
	}
}

/** A link card's picture may be 1,000,000 bytes at most; this leaves some room. */
export const THUMB_BYTES = 950_000;
const KEEP = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/** A link card's picture, kept as it came when it is small enough, else saved smaller. */
export async function fitThumb(blob: Blob): Promise<Blob | null> {
	if (blob.size <= THUMB_BYTES && KEEP.has(blob.type)) return blob;
	const bitmap = await createImageBitmap(blob);
	try {
		return (await draw(bitmap, THUMB_BYTES, [2000, 1400, 1000, 700], false))?.blob ?? null;
	} finally {
		bitmap.close();
	}
}
