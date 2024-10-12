// scratch: first attempt at logging in with plain fetch
const LOGIN_URL = 'https://launchpad.classlink.com/pisd';

async function main(): Promise<void> {
	const body = new URLSearchParams({ username: process.env['SKY_USER'] ?? '', password: process.env['SKY_PASS'] ?? '' });
	const res = await fetch(LOGIN_URL, { method: 'POST', body, headers: { Referer: LOGIN_URL }, redirect: 'manual' });
	console.log(res.status);
	const html = await res.text();
	const csrf = /name="_csrf" value="([^"]*)"/.exec(html)?.[1];
	console.log('csrf', csrf);
	if (!csrf) throw new Error('no csrf field on the login page');
	for (const [k, v] of res.headers) console.log(k, v);
	const next = res.headers.get('location');
	if (next) console.log('next hop', next, (await fetch(next, { redirect: 'manual' })).status);
}

main();
