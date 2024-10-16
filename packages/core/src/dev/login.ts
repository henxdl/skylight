// scratch: first attempt at logging in with plain fetch
import { Jar } from './cookies.js';
const LOGIN_URL = 'https://launchpad.classlink.com/pisd';

// the field comes back html-escaped, decode before submitting
function decode(s: string): string {
	return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x2B;/g, '+').replace(/&#x3D;/g, '=');
}

const jar = new Jar();
const t0 = Date.now();
const since = (): string => `${Date.now() - t0}ms`;

// copied from the browser's network tab, byte for byte
const BROWSER_HEADERS = {
	'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
	Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
	'Accept-Language': 'en-US,en;q=0.9',
	'X-Requested-With': 'XMLHttpRequest'
};

// single-use token, fetch it right before each post instead of reusing one
async function freshCsrf(): Promise<string> {
	const page = await fetch(LOGIN_URL, { headers: { ...BROWSER_HEADERS, Cookie: jar.header() } });
	jar.store(page);
	return decode(/name="_csrf" value="([^"]*)"/.exec(await page.text())?.[1] ?? '');
}

async function main(): Promise<void> {
	const body = new URLSearchParams({ username: process.env['SKY_USER'] ?? '', password: process.env['SKY_PASS'] ?? '' });
	const res = await fetch(LOGIN_URL, { method: 'POST', body, headers: { ...BROWSER_HEADERS, Referer: LOGIN_URL, Cookie: jar.header() }, redirect: 'manual' });
	jar.store(res);
	console.log('login response at', since());
	console.log(res.status);
	const csrf = await freshCsrf();
	if (!csrf) throw new Error('no csrf field on the login page');
	const next = res.headers.get('location');
	if (next) console.log('next hop', next, (await fetch(next, { redirect: 'manual', headers: { Cookie: jar.header() } })).status);
	const landing = await fetch('https://skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home', { headers: { ...BROWSER_HEADERS, Cookie: jar.header() }, redirect: 'manual' });
	console.log('landing', landing.status, landing.headers.get('location'));
}

main();
