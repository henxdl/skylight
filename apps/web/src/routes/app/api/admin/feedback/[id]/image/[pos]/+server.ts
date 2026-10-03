import { api, HttpFail, requireAdmin } from '$lib/server/api';

// user-uploaded bytes, so it's served as an inert image: nosniff, no script or anything else allowed to load
export const GET = api(async (event) => {
	requireAdmin(event);
	const pos = Number(event.params.pos);
	if (!Number.isInteger(pos) || pos < 0) throw new HttpFail(404, 'Not found.');
	const img = await event.locals.services.feedback.image(event.params.id ?? '', pos);
	if (!img) throw new HttpFail(404, 'Not found.');
	return new Response(img.bytes as Uint8Array<ArrayBuffer>, {
		headers: {
			'content-type': img.mime,
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox"
		}
	});
});
