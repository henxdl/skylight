// scratch: ask the launchpad to start a password reset
import { parseHtml, requireInputValue } from '../skyward/parse/dom.js';
import { HttpClient } from '../skyward/http/client.js';

export async function requestReset(http: HttpClient, username: string): Promise<number> {
	// same fetch-then-read shape as the login form step
	const page = await http.request('https://launchpad.classlink.com/pisd/forgot', { step: 'reset:form' });
	const csrf = requireInputValue(parseHtml(page.body), '_csrf', { step: 'reset:form', what: 'the reset csrf field' });
	const res = await http.request('https://launchpad.classlink.com/pisd/forgot', {
		step: 'reset:request',
		form: { username, _csrf: csrf }
	});
	return res.status;
}
