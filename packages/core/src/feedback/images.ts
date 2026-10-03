export const FEEDBACK_MAX_IMAGES = 3;
// decoded bytes per image, the client downscales to well under this
export const FEEDBACK_IMAGE_MAX_BYTES = 600 * 1024;
export const FEEDBACK_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

export type FeedbackImageMime = (typeof FEEDBACK_IMAGE_MIMES)[number];

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0): boolean =>
	b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

// the declared mime comes from the client, so the type is decided by the first bytes only
export function sniffImage(b: Uint8Array): FeedbackImageMime | null {
	if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
	if (startsWith(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
	// GIF87a / GIF89a
	if (startsWith(b, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith(b, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return 'image/gif';
	// RIFF....WEBP
	if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
	return null;
}
