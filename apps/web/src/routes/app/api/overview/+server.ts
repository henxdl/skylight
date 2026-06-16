import { json } from '@sveltejs/kit';
import { HttpFail, api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8';

const SYSTEM =
	"You write one line for a high school student's grade dashboard from the data below. Keep it short.";

export const POST = api(async (event) => {
	const { ai } = event.locals.services;
	if (!ai) throw new HttpFail(404, 'AI overview is not enabled on this server.');
	await enforce(event, `ai:${event.getClientAddress()}`, 12, 3600);

	const b = await readJson<{ digest: string }>(event);
	const digest = str(b.digest, 20_000).trim();
	if (!digest) throw new HttpFail(400, 'Nothing to summarize.');

	const out = (await ai.run(MODEL, {
		messages: [
			{ role: 'system', content: SYSTEM },
			{ role: 'user', content: digest }
		],
		max_tokens: 80,
		temperature: 0.1 // fact summary, not creative writing
	})) as { response?: string };
	const text = (out.response ?? '').trim().slice(0, 300);
	if (!text) throw new HttpFail(502, 'The model returned nothing. Try again.');
	record(event, (a) => a.count('feature', 'ai-overview'));
	return json({ text });
});
