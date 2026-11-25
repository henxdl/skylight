import { describe, expect, it } from 'vitest';
import { SqlRateLimiter } from '@skylight/adapter-sql';
import { NodeSqliteDriver } from './index.js';

async function limiter(now: () => number) {
	const rl = new SqlRateLimiter(new NodeSqliteDriver(':memory:'), now);
	await rl.migrate();
	return rl;
}

describe('SqlRateLimiter', () => {
	it('allows up to the limit then blocks', async () => {
		const rl = await limiter(() => 1000);
		expect((await rl.hit('a', 2, 60)).allowed).toBe(true);
		expect((await rl.hit('a', 2, 60)).allowed).toBe(true);
		const r = await rl.hit('a', 2, 60);
		expect(r.allowed).toBe(false);
		expect(r.retryAfterSeconds).toBe(60);
	});

	it('keeps separate counters per key', async () => {
		const rl = await limiter(() => 1000);
		expect((await rl.hit('login:user:alice', 1, 60)).allowed).toBe(true);
		expect((await rl.hit('login:user:bob', 1, 60)).allowed).toBe(true);
		expect((await rl.hit('login:user:alice', 1, 60)).allowed).toBe(false);
	});

	it('starts a fresh window once the old one ends', async () => {
		let t = 1000;
		const rl = await limiter(() => t);
		await rl.hit('a', 1, 60);
		expect((await rl.hit('a', 1, 60)).allowed).toBe(false);
		t += 61_000;
		expect((await rl.hit('a', 1, 60)).allowed).toBe(true);
	});

	it('counts down the retry time inside a window', async () => {
		let t = 0;
		const rl = await limiter(() => t);
		await rl.hit('a', 1, 60);
		t += 20_000;
		expect((await rl.hit('a', 1, 60)).retryAfterSeconds).toBe(40);
	});

	it('peeks without counting and turns false once the limit is used up', async () => {
		let t = 1000;
		const rl = await limiter(() => t);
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
