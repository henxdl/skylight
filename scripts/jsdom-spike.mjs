// spike: render the grades page in jsdom instead of a browser
import { JSDOM } from 'jsdom';

const html = process.env.SKY_HTML ?? '';
const dom = new JSDOM(html, { runScripts: 'dangerously', resources: 'usable' });
await new Promise((r) => setTimeout(r, 3000));
console.log(dom.window.document.querySelectorAll('tr').length, 'rows');
