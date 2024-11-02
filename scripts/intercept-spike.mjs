// spike: replay the page's own xhr calls instead of rendering it
const BASE = 'https://skyward.iscorp.com/PlanoISDTXSky/';
const cookie = process.env.SKY_COOKIE ?? '';

const res = await fetch(`${BASE}Grading/StudentSection/StudentAccess`, { headers: { Cookie: cookie } });
const html = await res.text();
const calls = [...html.matchAll(/\$\.ajax\(\{[^}]*url:\s*'([^']+)'/g)].map((m) => m[1]);
console.log(calls);
