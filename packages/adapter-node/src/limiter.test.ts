// Copyright (c) 2024 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { MemoryRateLimiter } from './index.js';

describe('MemoryRateLimiter', () => {
	it('allows up to the limit and then denies with a retry hint', async () => {
		let t = 1_000_000;
		const rl = new MemoryRateLimiter(() => t);
		for (let i = 0; i < 3; i++) expect((await rl.hit('login:user:a', 3, 60)).allowed).toBe(true);
		const r = await rl.hit('login:user:a', 3, 60);
		expect(r.allowed).toBe(false);
		expect(r.retryAfterSeconds).toBe(60);
		t += 20_000;
		expect((await rl.hit('login:user:a', 3, 60)).retryAfterSeconds).toBe(40);
	});

	it('starts a fresh window once the old one has expired', async () => {
		let t = 5_000;
		const rl = new MemoryRateLimiter(() => t);
		await rl.hit('k', 1, 10);
		expect((await rl.hit('k', 1, 10)).allowed).toBe(false);
		t += 10_000;
		expect((await rl.hit('k', 1, 10)).allowed).toBe(true);
	});

	it('keeps separate counters per key', async () => {
		const rl = new MemoryRateLimiter(() => 1);
		await rl.hit('a', 1, 10);
		expect((await rl.hit('b', 1, 10)).allowed).toBe(true);
		expect((await rl.hit('a', 1, 10)).allowed).toBe(false);
	});

	it('reports at least one second of retry even in the last millisecond', async () => {
		let t = 0;
		const rl = new MemoryRateLimiter(() => t);
		await rl.hit('k', 1, 5);
		t = 4_999;
		expect((await rl.hit('k', 1, 5)).retryAfterSeconds).toBe(1);
	});

	it('peeks without counting and turns false once the limit is used up', async () => {
		let t = 1000;
		const rl = new MemoryRateLimiter(() => t);
		expect(await rl.peek('p', 2, 60)).toEqual({ allowed: true, retryAfterSeconds: 60 });
		await rl.hit('p', 2, 60);
		expect((await rl.peek('p', 2, 60)).allowed).toBe(true);
		expect((await rl.peek('p', 2, 60)).allowed).toBe(true);
		await rl.hit('p', 2, 60);
		t += 20_000;
		expect(await rl.peek('p', 2, 60)).toEqual({ allowed: false, retryAfterSeconds: 40 });
		t += 41_000;
		expect((await rl.peek('p', 2, 60)).allowed).toBe(true);
	});
});
