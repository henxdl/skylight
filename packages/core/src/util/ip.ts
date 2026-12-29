// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEX = /^[0-9a-f]{1,4}$/;

function v4Groups(s: string): number[] | null {
	const m = V4.exec(s);
	if (!m) return null;
	const o = m.slice(1).map(Number);
	return o.every((n) => n <= 255) ? o : null;
}

function v6Groups(s: string): number[] | null {
	const halves = s.split('::');
	if (halves.length > 2) return null;
	const parts = halves.map((h) => (h ? h.split(':') : []));
	const last = parts.at(-1)!;
	const v4 = last.length ? v4Groups(last.at(-1)!) : null;
	if (v4) last.splice(-1, 1, ((v4[0]! << 8) | v4[1]!).toString(16), ((v4[2]! << 8) | v4[3]!).toString(16));
	if (!parts.every((p) => p.every((g) => HEX.test(g)))) return null;
	const head = parts[0]!.map((g) => parseInt(g, 16));
	if (parts.length === 1) return head.length === 8 ? head : null;
	const tail = parts[1]!.map((g) => parseInt(g, 16));
	const fill = 8 - head.length - tail.length;
	return fill >= 1 ? [...head, ...Array<number>(fill).fill(0), ...tail] : null;
}

// one ipv6 subscriber usually gets a whole /64, so per-address limits would be free to dodge
export function ipBucket(ip: string): string {
	if (v4Groups(ip)) return ip;
	const g = v6Groups(ip.toLowerCase().replace(/%.*$/, ''));
	if (!g) return ip;
	if (g.slice(0, 6).join() === '0,0,0,0,0,65535') return [g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255].join('.');
	return `${g.slice(0, 4).map((n) => n.toString(16)).join(':')}::/64`;
}
