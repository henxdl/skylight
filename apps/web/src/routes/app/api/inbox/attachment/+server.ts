// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { DEFAULT_DISTRICT, fetchAttachment, safeFilename } from '@skylight/core';
import { api, readJson } from '$lib/server/api';
import { inboxRun, validId, type InboxAuthBody } from '../session';

// forced download, staff html or svg can't run on this origin
export const POST = api(async (event) => {
	const b = await readJson<InboxAuthBody & { id: string }>(event);
	const id = validId(b.id);
	const { value: file, resume } = await inboxRun(event, b, (creds, cp) => fetchAttachment(DEFAULT_DISTRICT, creds, cp, id));
	const name = safeFilename(file.name);
	const ascii = name.replace(/[^\x20-\x7e]/g, '_');
	return new Response(file.body, {
		headers: {
			'content-type': 'application/octet-stream',
			'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'no-store',
			...(resume ? { 'x-skylight-resume': resume } : {})
		}
	});
});
