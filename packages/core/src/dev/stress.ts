// stress: run the chain repeatedly to look for flakiness
import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { PLANO_ISD } from '../skyward/districts/plano.js';
import { HttpClient } from '../skyward/http/client.js';

const runs = Number(process.env['RUNS'] ?? 50);
let ok = 0;
for (let i = 0; i < runs; i++) {
	try {
		const credentials = { username: process.env['SKY_USER'] ?? '', password: process.env['SKY_PASS'] ?? '' };
		await new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials }, new HttpClient());
		ok++;
	} catch (e) {
		console.log(`run ${i + 1} failed:`, (e as Error).message);
	}
}
console.log(`${ok}/${runs} ok`);
