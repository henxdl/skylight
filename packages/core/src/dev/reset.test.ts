import { describe, expect, it } from 'vitest';
import { HttpClient } from '../skyward/http/client.js';
import { requestReset } from './reset.js';

describe('requestReset', () => {
	it('reads the csrf field from the form before posting', async () => {
		const seen: string[] = [];
		const fetchImpl = async (url: string | URL, init: RequestInit = {}): Promise<Response> => {
			if (init.method === 'POST') {
				seen.push(String(init.body));
				return new Response('ok');
			}
			return new Response('<form><input type="hidden" name="_csrf" value="abc"></form>');
		};
		const status = await requestReset(new HttpClient({ fetch: fetchImpl }), 'student');
		expect(status).toBe(200);
		expect(seen[0]).toContain('_csrf=abc');
	});
});
