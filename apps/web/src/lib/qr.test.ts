// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { formatBits, qrEncode, qrMatrix } from './qr';

// checked by decoding it with zxing
const HELLO = [
	'#######..#.##.#######',
	'#.....#...#...#.....#',
	'#.###.#.####..#.###.#',
	'#.###.#.###.#.#.###.#',
	'#.###.#.#.#.#.#.###.#',
	'#.....#.#..#..#.....#',
	'#######.#.#.#.#######',
	'........#.#..........',
	'#.#####..#.#..#####..',
	'.##.##.#.#.########.#',
	'#.#.####.##.###..###.',
	'#.#..#...#.###..###..',
	'...#.#####..###.....#',
	'........#.#.#...##..#',
	'#######....#..#...##.',
	'#.....#.#....#.#.####',
	'#.###.#.#..#..##....#',
	'#.###.#.##..######...',
	'#.###.#.##..#..#..#..',
	'#.....#..##.##..###..',
	'#######.##.##.#.#..#.'
];

const rows = (m: boolean[][]) => m.map((r) => r.map((c) => (c ? '#' : '.')).join(''));

describe('qrEncode', () => {
	it('picks the smallest version that fits at level M in byte mode', () => {
		const caps = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
		caps.forEach((n, i) => {
			expect(qrEncode('a'.repeat(n)).version).toBe(i + 1);
			if (i < 9) expect(qrEncode('a'.repeat(n + 1)).version).toBe(i + 2);
		});
		expect(() => qrEncode('a'.repeat(214))).toThrow();
	});

	it('sizes the symbol 4 modules per version plus 17', () => {
		const q = qrEncode('a'.repeat(100));
		expect(q.size).toBe(q.version * 4 + 17);
		expect(q.modules).toHaveLength(q.size);
		expect(q.modules.every((r) => r.length === q.size)).toBe(true);
	});

	it('matches the standard format strings for level M', () => {
		const want = [
			'101010000010010',
			'101000100100101',
			'101111001111100',
			'101101101001011',
			'100010111111001',
			'100000011001110',
			'100111110010111',
			'100101010100000'
		];
		expect(
			[0, 1, 2, 3, 4, 5, 6, 7].map((m) => formatBits(m).toString(2).padStart(15, '0'))
		).toEqual(want);
	});

	it('writes the format bits next to the top left finder', () => {
		const q = qrEncode('hello world');
		const f = formatBits(q.mask);
		const got = [0, 1, 2, 3, 4, 5, 7, 8].map((y) => q.modules[y]![8]);
		expect(got).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => ((f >>> i) & 1) === 1));
	});

	it('yields a stable matrix for a fixed input', () => {
		const q = qrEncode('hello world');
		expect(q.version).toBe(1);
		expect(q.mask).toBe(2);
		expect(rows(qrMatrix('hello world'))).toEqual(HELLO);
	});

	it('adds version info from version 7 up', () => {
		const q = qrEncode('a'.repeat(110));
		expect(q.version).toBe(7);
		const bits = Array.from(
			{ length: 18 },
			(_, i) => q.modules[q.size - 11 + (i % 3)]![Math.floor(i / 3)]
		);
		expect(bits).toEqual(Array.from({ length: 18 }, (_, i) => ((0x07c94 >>> i) & 1) === 1));
	});
});
