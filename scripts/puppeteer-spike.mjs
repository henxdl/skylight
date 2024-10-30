// spike: log in with the fetch chain, then hand the cookies to a real browser
import puppeteer from 'puppeteer';

const BASE = 'https://skyward.iscorp.com/PlanoISDTXSky/';
const GRADES_URL = `${BASE}Grading/StudentSection/StudentAccess`;
const cookies = JSON.parse(process.env.SKY_COOKIES ?? '[]');

const browser = await puppeteer.launch();
const page = await browser.newPage();
await page.setCookie(...cookies.map((c) => ({ ...c, url: BASE })));
await page.goto(GRADES_URL);
console.log('sent', cookies.map((c) => `${c.name} domain=${c.domain} secure=${c.secure}`));
console.log('browser has', (await page.cookies()).map((c) => `${c.name} domain=${c.domain} httpOnly=${c.httpOnly}`));
console.log(page.url());
await browser.close();
