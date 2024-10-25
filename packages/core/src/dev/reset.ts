// scratch: ask the launchpad to start a password reset
import { HttpClient } from '../skyward/http/client.js';

export async function requestReset(http: HttpClient, username: string): Promise<number> {
	const res = await http.request('https://launchpad.classlink.com/pisd/forgot', {
		step: 'reset:request',
		form: { username }
	});
	return res.status;
}
