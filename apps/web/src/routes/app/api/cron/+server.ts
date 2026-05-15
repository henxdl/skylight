import { json } from '@sveltejs/kit';
import { runBackgroundSync } from '@skylight/core';
import { HttpFail, api, record } from '$lib/server/api';

// constant-time compare against the shared secret from the scheduler
export const POST = api(async (event) => {
	const { cronSecret, accounts, subrequestBudget } = event.locals.services;
	const hdr = event.request.headers.get('authorization') ?? '';
	if (!cronSecret || !ctEq(hdr, `Bearer ${cronSecret}`)) throw new HttpFail(401, 'Unauthorized.');

	const budget = subrequestBudget === undefined ? {} : { budget: subrequestBudget };

	return json(await runBackgroundSync(accounts, budget));
});

function ctEq(a: string, b: string): boolean {
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	return diff === 0;
}
