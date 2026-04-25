import { CookieJar, DEFAULT_DISTRICT, HttpClient, SkywardError, buildSnapshot, type SkywardErrorKind } from '@skylight/core';
import { HttpFail, api, clientIp, enforce, readJson, str } from '$lib/server/api';

// guest mode: password only lives for this one request, never stored
const MESSAGES: Record<SkywardErrorKind, string> = {
	credentials: 'Skyward rejected that username or password.',
	expired: 'The Skyward session expired mid-sync. Please try again.',
	transport: "Couldn't reach Skyward. Please try again in a moment.",
	protocol: 'Skyward responded in a way we did not expect. Please try again.',
	parse: 'Skyward returned data we could not read. Please try again.',
	'rate-limited': 'Skyward asked us to slow down. Wait a minute and try again.'
};

export const POST = api(async (event) => {
	const body = await readJson<{ username: string; password: string }>(event);

	const username = str(body.username).trim();
	const password = str(body.password);
	if (!username || !password) throw new HttpFail(400, 'Username and password are required.');
	await enforce(event, `sync:ip:${clientIp(event)}`, 8, 600);
	await enforce(event, `sync:skyward:${username.toLowerCase()}`, 6, 600);
	const run = async (send: (o: unknown) => void): Promise<void> => {
		const snapshot = await buildSnapshot(new HttpClient({ jar: new CookieJar() }), DEFAULT_DISTRICT, { username, password }, (p) => send({ type: 'progress', ...p }));
		send({ type: 'done', snapshot, changes: null });
	};

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + '\n'));
			try {
				await run(send);
			} catch (e) {
				const kind: SkywardErrorKind = e instanceof SkywardError ? e.kind : 'protocol';
				// never log the message, it can carry raw response text
				console.error('sync failed', e);
				send({
					type: 'error',
					kind,
					message: MESSAGES[kind]
				});
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }
	});
});
