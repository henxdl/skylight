// client side prep for feedback attachments: downscale and re-encode through a canvas, which also drops metadata
import { FEEDBACK_IMAGE_MAX_BYTES } from '@skylight/core';

export interface PreparedImage {
	mime: string;
	// base64, no data: prefix
	data: string;
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
// refused before any decoding so a huge file can't stall the tab
const MAX_INPUT = 5 * 1024 * 1024;
const MAX_EDGE = 1600;
// a png this small is kept as png, anything bigger goes lossy
const PNG_KEEP = 150 * 1024;
// stays well under the server cap
const TARGET = Math.min(400 * 1024, FEEDBACK_IMAGE_MAX_BYTES);

export const IMAGE_ACCEPT = ACCEPTED.join(',');

const toBlob = (c: HTMLCanvasElement, type: string, q?: number): Promise<Blob | null> =>
	new Promise((res) => c.toBlob(res, type, q));

const toB64 = (b: Blob): Promise<string> =>
	new Promise((res, rej) => {
		const r = new FileReader();
		r.onload = () => res(String(r.result).split(',')[1] ?? '');
		r.onerror = () => rej(r.error);
		r.readAsDataURL(b);
	});

export async function prepareImage(file: File): Promise<PreparedImage> {
	if (!ACCEPTED.includes(file.type)) throw new Error('Only png, jpeg, webp and gif images can be attached.');
	if (file.size > MAX_INPUT) throw new Error('That image is over 5 MB.');
	let bmp: ImageBitmap;
	try {
		bmp = await createImageBitmap(file);
	} catch {
		throw new Error('That image could not be read.');
	}
	let scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
	try {
		// each pass shrinks a little more if the lossy encode is still over target
		for (let pass = 0; pass < 4; pass++) {
			const c = document.createElement('canvas');
			c.width = Math.max(1, Math.round(bmp.width * scale));
			c.height = Math.max(1, Math.round(bmp.height * scale));
			const ctx = c.getContext('2d');
			if (!ctx) throw new Error('That image could not be read.');
			ctx.drawImage(bmp, 0, 0, c.width, c.height);
			if (pass === 0 && file.type !== 'image/jpeg') {
				const png = await toBlob(c, 'image/png');
				if (png && png.type === 'image/png' && png.size <= PNG_KEEP) return { mime: 'image/png', data: await toB64(png) };
			}
			// lossy formats have no (jpeg) or unreliable alpha, so transparent areas go white instead of black
			ctx.globalCompositeOperation = 'destination-over';
			ctx.fillStyle = '#fff';
			ctx.fillRect(0, 0, c.width, c.height);
			const q = 0.82 - pass * 0.1;
			// safari ignores webp and hands back png, so the type is checked
			const webp = await toBlob(c, 'image/webp', q);
			const out = webp && webp.type === 'image/webp' ? webp : await toBlob(c, 'image/jpeg', q);
			if (out && out.size <= TARGET) return { mime: out.type, data: await toB64(out) };
			scale *= 0.8;
		}
	} finally {
		bmp.close();
	}
	throw new Error('That image is too large to attach.');
}
