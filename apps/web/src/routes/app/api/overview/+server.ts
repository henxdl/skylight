// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import {
	courseClaimsAreGrounded,
	numbersAreGrounded,
	overviewIsConsistent,
	parseCourseGrades,
	withDirections
} from '@skylight/core';
import { HttpFail, api, enforce, readJson, record, requireSession, str } from '$lib/server/api';

// llama-3.1-8b-instruct-fp8 was retired 2026-11-20, every call came back as AiError 5028
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

interface AiOut {
	response?: string;
	choices?: Array<{ message?: { content?: string | null } }>;
}

// newer models answer in the openai shape instead of { response }
const textOf = (out: AiOut): string => out.response ?? out.choices?.[0]?.message?.content ?? '';

// numeric provider code only, the message itself isn't logged
function aiCode(e: unknown): string {
	const c = (e as { code?: unknown } | null)?.code;
	if (typeof c === 'number') return String(c);
	return (e instanceof Error && /^(\d{4})\b/.exec(e.message)?.[1]) || '?';
}

// a rule list made 3.3-70b reply only "your overall grade is A"
const SYSTEM =
	"You write a one-sentence summary for the top of a high school student's grade dashboard, speaking to the student as \"you\". " +
	'Write one sentence of 15 to 30 words with two parts. First, where they stand overall: the letter and the number from the ' +
	"'Overall average' fact. Second, the line under 'Detail to mention': for a class grade change, name the class, the " +
	'assignment score, whether the class grade went up or down, and the new class grade; for a lowest or highest grade, name ' +
	'the class and its grade. ' +
	"If the detail is 'none', write only about the overall grade and don't mention that there is nothing else. " +
	'Copy numbers, class names and assignment names exactly from the facts, and keep every number with the class it belongs to. ' +
	'A change marked UP went up and one marked DOWN went down; write the direction in plain lowercase words. ' +
	"Use only the overall letter given in the 'Overall average' fact. " +
	'No greeting, emojis, advice, encouragement or predictions. Vary the wording.';

export const POST = api(async (event) => {
	const { ai } = event.locals.services;
	if (!ai) throw new HttpFail(404, 'AI overview is not enabled on this server.');
	await enforce(event, `ai:${requireSession(event).user.id}`, 12, 3600);

	const b = await readJson<{ digest: string }>(event);
	const raw = str(b.digest, 3500).trim();
	if (!raw) throw new HttpFail(400, 'Nothing to summarize.');
	// up/down and sizes spelled out, so the model doesn't read a drop as an improvement
	const digest = withDirections(raw);

	let miss = 'overview-failed';
	for (let i = 0; i < 2; i++) {
		let out: AiOut;
		try {
			out = (await ai.run(MODEL, {
				messages: [
					{ role: 'system', content: SYSTEM },
					{ role: 'user', content: digest }
				],
				max_tokens: 80,
				temperature: i ? 0.3 : 0.1 // fact summary, not creative writing
			})) as AiOut;
		} catch (e) {
			// the provider's own error never echoes the request back, safe to log
			console.error('ai failed', e instanceof Error ? e.name : typeof e, aiCode(e));
			miss = 'overview-failed';
			continue;
		}
		const text = textOf(out).trim().slice(0, 300);
		if (!text) {
			miss = 'overview-empty';
			continue;
		}
		if (
			!numbersAreGrounded(text, digest) ||
			!courseClaimsAreGrounded(text, parseCourseGrades(digest)) ||
			!overviewIsConsistent(text, raw)
		) {
			miss = 'overview-rejected';
			continue;
		}
		record(event, (a) => a.count('feature', 'ai-overview'));
		return json({ text });
	}
	record(event, (a) => a.count(miss));
	return json({ text: null });
});
