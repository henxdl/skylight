// shelved: drive the whole login in the browser, no cookie injection (flaky, see notes.md)
import puppeteer from 'puppeteer';

const LAUNCHPAD = 'https://launchpad.classlink.com/pisd';
const GRADES_URL = 'https://skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess';

async function run() {
	const browser = await puppeteer.launch();
const page = await browser.newPage();
await page.goto(LAUNCHPAD);
await page.type('input[name="username"]', process.env.SKY_USER ?? '');
await page.type('input[name="password"]', process.env.SKY_PASS ?? '');
await Promise.all([page.waitForNavigation(), page.click('button[type="submit"]')]);
await page.goto(GRADES_URL);
await page.waitForSelector('#grid_studentSection', { timeout: 15_000 });
if (!page.url().includes('StudentSection')) await page.screenshot({ path: `fail-${Date.now()}.png` });
console.log(page.url(), (await page.content()).length);
	await browser.close();
}

for (let attempt = 1; attempt <= 3; attempt++) {
	try {
		await run();
		break;
	} catch (e) {
		console.log(`attempt ${attempt} failed`, e.message);
	}
}
