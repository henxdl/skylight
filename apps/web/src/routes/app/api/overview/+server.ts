// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import {
	courseClaimsAreGrounded,
	numbersAreGrounded,
	overviewIsConsistent,
	parseCourseGrades,
	withDirections
} from '@skylight/core';
import { HttpFail, api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8';

const SYSTEM =
	"You write one line for a high school student's grade dashboard, from the facts given and nothing else. " +
	'Speak to the student directly in second person: "you" and "your". Never write "the student", "they", "he" or "she". ' +
	'Rules: ONE short sentence, under 25 words. Every number and every class or test name you write must appear in ' +
	'the facts, and a number always belongs to the class or line it came from; never invent, estimate, add one, or ' +
	"move a number to a different class. Say how the overall grade is doing using exactly the letter in the 'Overall " +
	"average' fact, never another letter. Direction is already worked out in the facts: where a change says UP or " +
	'DOWN (or up/down), use that direction and never the opposite; a drop is never an improvement, so do not say ' +
	'improved, rose or gained for something that went DOWN, and do not say dropped or fell for something that went UP. ' +
	"If a 'Lowest grade' fact is given, you may name that exact class and number as the lowest; it has already been " +
	"worked out, so don't pick a different one yourself. If there's no 'Lowest grade' fact, mention a recent change " +
	'instead if one is listed, or just the overall grade if not. If you are not sure of something, leave it out. ' +
	'Phrase it differently each time rather than reusing the same sentence shape. No greeting, no emojis, no advice or predictions.';

export const POST = api(async (event) => {
	const { ai } = event.locals.services;
	if (!ai) throw new HttpFail(404, 'AI overview is not enabled on this server.');
	await enforce(event, `ai:${event.locals.session?.user.id ?? clientIp(event)}`, 12, 3600);

	const b = await readJson<{ digest: string }>(event);
	const raw = str(b.digest, 3500).trim();
	if (!raw) throw new HttpFail(400, 'Nothing to summarize.');
	// up/down and sizes spelled out, so the model doesn't read a drop as an improvement
	const digest = withDirections(raw);

	let out: { response?: string };
	try {
		out = await ai.run(MODEL, {
			messages: [
				{ role: 'system', content: SYSTEM },
				{ role: 'user', content: digest }
			],
			max_tokens: 80,
			temperature: 0.1 // fact summary, not creative writing
		});
	} catch (e) {
		// the provider's own error never echoes the request back, safe to log
		console.error('ai failed', e instanceof Error ? e.name : typeof e);
		throw new HttpFail(502, 'The AI service is unavailable right now. Try again later.');
	}
	const text = (out.response ?? '').trim().slice(0, 300);
	if (!text) throw new HttpFail(502, 'The model returned nothing. Try again.');
	if (
		!numbersAreGrounded(text, digest) ||
		!courseClaimsAreGrounded(text, parseCourseGrades(digest)) ||
		!overviewIsConsistent(text, digest)
	) {
		throw new HttpFail(502, 'The summary didn\x27t match your data, so it was discarded. Try again.');
	}
	record(event, (a) => a.count('feature', 'ai-overview'));
	return json({ text });
});
