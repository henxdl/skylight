import { HttpFail, api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

// only allow-listed labels get counted, nothing a visitor types ends up stored
const FEATURES = new Set(['whatif', 'solver', 'theme']);
const ROUTE = /^\/[\w\-/()[\].]{0,80}$/;
const BOT = /bot|crawl|spider|slurp|headless|preview|lighthouse|monitor/i;

interface Item {
	type: string;
	detail: string;
}

async function items(event: Parameters<typeof readJson>[0]): Promise<Item[]> {
	const body = await readJson<{ type: string; detail: string }>(event);
	return [{ type: str(body.type, 20), detail: str(body.detail, 100) }];
}

export const POST = api(async (event) => {
	await enforce(event, `event:ip:${clientIp(event)}`, 60, 60);
	const list = await items(event);
	for (const i of list) {
		const ok = (i.type === 'pageview' && ROUTE.test(i.detail)) || (i.type === 'feature' && FEATURES.has(i.detail));
		if (!ok) throw new HttpFail(400, 'Unknown event.');
	}
	const agent = event.request.headers.get('user-agent') ?? '';
	if (BOT.test(agent)) return new Response(null, { status: 204 });

	const ip = clientIp(event);
	record(event, async (a) => {
		let visited = false;
		for (const i of list) {
			if (i.type === 'pageview') {
				await a.count('pageview', i.detail);
				visited = true;
			} else await a.count('feature', i.detail);
		}
		if (visited) await a.seen('visitor', event.locals.session?.user.id ?? ip);
	});
	return new Response(null, { status: 204 });
});
