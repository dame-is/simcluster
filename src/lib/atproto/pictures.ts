/**
 * Which types of picture from a member's repo are shown, in the rooms that
 * fetch them through a space (redth.at, Photos and the chat), and what is
 * known of one before it is fetched.
 */

/**
 * A picture kept in a space, as it is asked for and laid out: whose repo its
 * blob is in, its CID and type, what it shows in words, and its shape. A
 * photo in an album and a picture with a line of chat are both one.
 */
export type SpacePicture = {
	repo: string;
	blob: string;
	mime: string;
	alt: string;
	width: number;
	height: number;
};

/** Only these types are shown. It lists what is let through, so one that isn't here is not shown. */
const SHOWN = new Set(
	['jpeg', 'jpg', 'png', 'gif', 'webp', 'avif', 'heic', 'heif', 'bmp', 'tiff', 'jxl'].map(
		(kind) => `image/${kind}`
	)
);

/** A picture's type as a Blob takes it, in lower case and without parameters, or null when it isn't one that is shown. */
export function pictureType(type: string): string | null {
	const bare = type.split(';')[0].trim().toLowerCase();
	return SHOWN.has(bare) ? bare : null;
}
