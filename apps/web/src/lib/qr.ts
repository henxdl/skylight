// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// qr encoder, byte mode at error correction M, versions 1 to 10, after nayuki's reference

export interface QrCode {
	version: number;
	mask: number;
	size: number;
	modules: boolean[][];
}

const MAX_VERSION = 10;
const ECC_PER_BLOCK: readonly number[] = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS: readonly number[] = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ECL_M = 0;
const N1 = 3;
const N2 = 3;
const N3 = 40;
const N4 = 10;

const bit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

function rawModules(ver: number): number {
	let r = (16 * ver + 128) * ver + 64;
	if (ver >= 2) {
		const n = Math.floor(ver / 7) + 2;
		r -= (25 * n - 10) * n - 55;
		if (ver >= 7) r -= 36;
	}
	return r;
}

const dataCodewords = (ver: number): number =>
	Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver - 1]! * BLOCKS[ver - 1]!;

export function formatBits(mask: number): number {
	const data = (ECL_M << 3) | mask;
	let rem = data;
	for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
	return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(ver: number): number {
	let rem = ver;
	for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
	return (ver << 12) | rem;
}

function alignPositions(ver: number): number[] {
	if (ver === 1) return [];
	const size = ver * 4 + 17;
	const n = Math.floor(ver / 7) + 2;
	const step = Math.floor((ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
	const r = [6];
	for (let pos = size - 7; r.length < n; pos -= step) r.splice(1, 0, pos);
	return r;
}

function gfMul(x: number, y: number): number {
	let z = 0;
	for (let i = 7; i >= 0; i--) {
		z = (z << 1) ^ ((z >>> 7) * 0x11d);
		z ^= ((y >>> i) & 1) * x;
	}
	return z;
}

function rsDivisor(degree: number): number[] {
	const r: number[] = new Array<number>(degree).fill(0);
	r[degree - 1] = 1;
	let root = 1;
	for (let i = 0; i < degree; i++) {
		for (let j = 0; j < r.length; j++) {
			r[j] = gfMul(r[j]!, root);
			if (j + 1 < r.length) r[j]! ^= r[j + 1]!;
		}
		root = gfMul(root, 0x02);
	}
	return r;
}

function rsRemainder(data: readonly number[], div: readonly number[]): number[] {
	const r: number[] = div.map(() => 0);
	for (const b of data) {
		const f = b ^ r.shift()!;
		r.push(0);
		div.forEach((c, i) => (r[i]! ^= gfMul(c, f)));
	}
	return r;
}

function encodeData(bytes: Uint8Array, ver: number): number[] {
	const bits: boolean[] = [];
	const put = (v: number, n: number) => {
		for (let i = n - 1; i >= 0; i--) bits.push(bit(v, i));
	};
	put(0b0100, 4);
	put(bytes.length, ver <= 9 ? 8 : 16);
	for (const b of bytes) put(b, 8);
	const cap = dataCodewords(ver) * 8;
	put(0, Math.min(4, cap - bits.length));
	put(0, (8 - (bits.length % 8)) % 8);
	const out: number[] = [];
	for (let i = 0; i < bits.length; i += 8)
		out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
	for (let pad = 0xec; out.length < cap / 8; pad ^= 0xec ^ 0x11) out.push(pad);
	return out;
}

function interleave(data: readonly number[], ver: number): number[] {
	const n = BLOCKS[ver - 1]!;
	const eccLen = ECC_PER_BLOCK[ver - 1]!;
	const raw = Math.floor(rawModules(ver) / 8);
	const short = n - (raw % n);
	const shortLen = Math.floor(raw / n);
	const div = rsDivisor(eccLen);
	const blocks: number[][] = [];
	for (let i = 0, k = 0; i < n; i++) {
		const dat = data.slice(k, k + shortLen - eccLen + (i < short ? 0 : 1));
		k += dat.length;
		const ecc = rsRemainder(dat, div);
		if (i < short) dat.push(0);
		blocks.push([...dat, ...ecc]);
	}
	const out: number[] = [];
	for (let i = 0; i < blocks[0]!.length; i++)
		blocks.forEach((b, j) => {
			if (i !== shortLen - eccLen || j >= short) out.push(b[i]!);
		});
	return out;
}

function masked(mask: number, x: number, y: number): boolean {
	switch (mask) {
		case 0:
			return (x + y) % 2 === 0;
		case 1:
			return y % 2 === 0;
		case 2:
			return x % 3 === 0;
		case 3:
			return (x + y) % 3 === 0;
		case 4:
			return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
		case 5:
			return ((x * y) % 2) + ((x * y) % 3) === 0;
		case 6:
			return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
		default:
			return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
	}
}

class Grid {
	readonly ver: number;
	readonly size: number;
	readonly m: boolean[][];
	readonly fn: boolean[][];

	constructor(ver: number) {
		this.ver = ver;
		this.size = ver * 4 + 17;
		this.m = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
		this.fn = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
	}

	set(x: number, y: number, dark: boolean) {
		this.m[y]![x] = dark;
		this.fn[y]![x] = true;
	}

	functionPatterns() {
		const s = this.size;
		for (let i = 0; i < s; i++) {
			this.set(6, i, i % 2 === 0);
			this.set(i, 6, i % 2 === 0);
		}
		this.finder(3, 3);
		this.finder(s - 4, 3);
		this.finder(3, s - 4);
		const al = alignPositions(this.ver);
		const last = al.length - 1;
		for (let i = 0; i < al.length; i++)
			for (let j = 0; j < al.length; j++) {
				if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
				this.align(al[i]!, al[j]!);
			}
		this.format(0);
		this.version();
	}

	finder(x: number, y: number) {
		for (let dy = -4; dy <= 4; dy++)
			for (let dx = -4; dx <= 4; dx++) {
				const d = Math.max(Math.abs(dx), Math.abs(dy));
				const xx = x + dx;
				const yy = y + dy;
				if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size)
					this.set(xx, yy, d !== 2 && d !== 4);
			}
	}

	align(x: number, y: number) {
		for (let dy = -2; dy <= 2; dy++)
			for (let dx = -2; dx <= 2; dx++)
				this.set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
	}

	format(mask: number) {
		const b = formatBits(mask);
		const s = this.size;
		for (let i = 0; i <= 5; i++) this.set(8, i, bit(b, i));
		this.set(8, 7, bit(b, 6));
		this.set(8, 8, bit(b, 7));
		this.set(7, 8, bit(b, 8));
		for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(b, i));
		for (let i = 0; i < 8; i++) this.set(s - 1 - i, 8, bit(b, i));
		for (let i = 8; i < 15; i++) this.set(8, s - 15 + i, bit(b, i));
		this.set(8, s - 8, true);
	}

	version() {
		if (this.ver < 7) return;
		const b = versionBits(this.ver);
		for (let i = 0; i < 18; i++) {
			const a = this.size - 11 + (i % 3);
			const c = Math.floor(i / 3);
			this.set(a, c, bit(b, i));
			this.set(c, a, bit(b, i));
		}
	}

	codewords(data: readonly number[]) {
		const s = this.size;
		let i = 0;
		for (let right = s - 1; right >= 1; right -= 2) {
			if (right === 6) right = 5;
			for (let vert = 0; vert < s; vert++)
				for (let j = 0; j < 2; j++) {
					const x = right - j;
					const up = ((right + 1) & 2) === 0;
					const y = up ? s - 1 - vert : vert;
					if (this.fn[y]![x] || i >= data.length * 8) continue;
					this.m[y]![x] = bit(data[i >>> 3]!, 7 - (i & 7));
					i++;
				}
		}
	}

	mask(mask: number) {
		for (let y = 0; y < this.size; y++)
			for (let x = 0; x < this.size; x++)
				if (!this.fn[y]![x] && masked(mask, x, y)) this.m[y]![x] = !this.m[y]![x];
	}

	penalty(): number {
		const s = this.size;
		let r = 0;
		const line = (at: (i: number) => boolean) => {
			let color = false;
			let run = 0;
			const hist = [0, 0, 0, 0, 0, 0, 0];
			for (let i = 0; i < s; i++) {
				if (at(i) === color) {
					run++;
					if (run === 5) r += N1;
					else if (run > 5) r++;
				} else {
					this.#history(run, hist);
					if (!color) r += this.#finderLike(hist) * N3;
					color = at(i);
					run = 1;
				}
			}
			if (color) {
				this.#history(run, hist);
				run = 0;
			}
			this.#history(run + s, hist);
			r += this.#finderLike(hist) * N3;
		};
		for (let y = 0; y < s; y++) line((x) => this.m[y]![x]!);
		for (let x = 0; x < s; x++) line((y) => this.m[y]![x]!);
		for (let y = 0; y < s - 1; y++)
			for (let x = 0; x < s - 1; x++) {
				const c = this.m[y]![x];
				if (c === this.m[y]![x + 1] && c === this.m[y + 1]![x] && c === this.m[y + 1]![x + 1])
					r += N2;
			}
		const dark = this.m.reduce((n, row) => n + row.filter(Boolean).length, 0);
		const tot = s * s;
		r += (Math.ceil(Math.abs(dark * 20 - tot * 10) / tot) - 1) * N4;
		return r;
	}

	// a light border is assumed outside the symbol, so the first run gets the width added
	#history(run: number, h: number[]) {
		if (h[0] === 0) run += this.size;
		h.pop();
		h.unshift(run);
	}

	#finderLike(h: readonly number[]): number {
		const n = h[1]!;
		const core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
		return (
			(core && h[0]! >= n * 4 && h[6]! >= n ? 1 : 0) +
			(core && h[6]! >= n * 4 && h[0]! >= n ? 1 : 0)
		);
	}
}

export function qrEncode(text: string, forceMask?: number): QrCode {
	const bytes = new TextEncoder().encode(text);
	let ver = 1;
	while (ver <= MAX_VERSION && 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 > dataCodewords(ver) * 8)
		ver++;
	if (ver > MAX_VERSION) throw new Error('Too long for a QR code.');
	const g = new Grid(ver);
	g.functionPatterns();
	g.codewords(interleave(encodeData(bytes, ver), ver));
	let mask = forceMask ?? -1;
	if (mask < 0) {
		let best = Infinity;
		for (let i = 0; i < 8; i++) {
			g.mask(i);
			g.format(i);
			const p = g.penalty();
			if (p < best) {
				best = p;
				mask = i;
			}
			g.mask(i);
		}
	}
	g.mask(mask);
	g.format(mask);
	return { version: ver, mask, size: g.size, modules: g.m };
}

export const qrMatrix = (text: string): boolean[][] => qrEncode(text).modules;
