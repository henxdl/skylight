import { describe, expect, it } from 'vitest';
import type { ReleaseRecord, ReleaseSeenRow, ReleaseStore } from '@skylight/ports';
import { effectiveSeen, parseRelease, ReleaseInvalidError, releaseToShow, Releases } from './releases.js';

const rel = (version: number, createdAt: number): ReleaseRecord => ({ version, title: `v${version}`, body: 'b', createdAt });

// in-memory stand-in for SqlReleaseStore, same semantics
class MemoryReleaseStore implements ReleaseStore {
	rows: ReleaseRecord[] = [];
	seen = new Map<string, number>();
	users: ReleaseSeenRow[] = [];
	async migrate() {}
	async latest() {
		return this.rows.at(-1) ?? null;
	}
	async list() {
		return [...this.rows].reverse();
	}
	async insert(r: ReleaseRecord) {
		this.rows.push(r);
	}
	async remove(version: number) {
		this.rows = this.rows.filter((r) => r.version !== version);
		for (const [k, v] of this.seen) if (v >= version) this.seen.set(k, version - 1);
	}
	async seenVersion(id: string) {
		return this.seen.get(id) ?? null;
	}
	async setSeen(id: string, v: number) {
		this.seen.set(id, Math.max(this.seen.get(id) ?? 0, v));
	}
	async seenRows() {
		return this.users.map((u) => ({ ...u, seen: this.seen.get(u.userId) ?? null }));
	}
}

describe('parseRelease', () => {
	it('trims and accepts a title and body', () => {
		expect(parseRelease({ title: ' New look ', body: ' Dark mode got darker. ' })).toEqual({
			title: 'New look',
			body: 'Dark mode got darker.'
		});
	});
	it('rejects empty, oversized and non-string fields', () => {
		expect(() => parseRelease({ title: '', body: 'x' })).toThrow(ReleaseInvalidError);
		expect(() => parseRelease({ title: 'x', body: '  ' })).toThrow(ReleaseInvalidError);
		expect(() => parseRelease({ title: 'x'.repeat(121), body: 'x' })).toThrow(ReleaseInvalidError);
		expect(() => parseRelease({ title: 'x', body: 'x'.repeat(2001) })).toThrow(ReleaseInvalidError);
		expect(() => parseRelease({ title: 5, body: {} })).toThrow(ReleaseInvalidError);
	});
});

describe('releaseToShow', () => {
	it('shows only the latest, and only when unseen', () => {
		expect(releaseToShow(rel(3, 0), 0)?.version).toBe(3);
		expect(releaseToShow(rel(3, 0), 2)?.version).toBe(3);
		expect(releaseToShow(rel(3, 0), 3)).toBeNull();
		expect(releaseToShow(null, 0)).toBeNull();
	});
});

describe('effectiveSeen', () => {
	const all = [rel(2, 200), rel(1, 100)];
	it('treats releases older than the account as seen', () => {
		expect(effectiveSeen(null, 150, all)).toBe(1);
		expect(effectiveSeen(null, 250, all)).toBe(2);
		expect(effectiveSeen(null, 50, all)).toBe(0);
	});
	it('keeps a higher stored version', () => {
		expect(effectiveSeen(2, 50, all)).toBe(2);
	});
});

describe('Releases', () => {
	it('numbers releases from 1 and reuses the number after deleting the latest', async () => {
		const s = new MemoryReleaseStore();
		const r = new Releases(s, () => 500);
		expect((await r.publish({ title: 'a', body: 'b' })).version).toBe(1);
		expect((await r.publish({ title: 'a', body: 'b' })).version).toBe(2);
		await r.markSeen('u');
		await r.removeLatest();
		expect((await r.publish({ title: 'c', body: 'd' })).version).toBe(2);
		expect((await r.pending('u', 0))?.title).toBe('c');
	});
	it('shows an old account only the latest release, then nothing once it is marked seen', async () => {
		const s = new MemoryReleaseStore();
		const r = new Releases(s, () => 500);
		await r.publish({ title: 'one', body: 'b' });
		await r.publish({ title: 'two', body: 'b' });
		expect((await r.pending('u', 100))?.title).toBe('two');
		await r.markSeen('u');
		expect(await r.pending('u', 100)).toBeNull();
		expect(await r.pending('new', 900)).toBeNull();
	});
	it('reports who has seen the latest', async () => {
		const s = new MemoryReleaseStore();
		s.users = [
			{ userId: 'a', username: 'amy', userCreatedAt: 100, seen: null },
			{ userId: 'b', username: 'bob', userCreatedAt: 900, seen: null }
		];
		const r = new Releases(s, () => 500);
		await r.publish({ title: 'one', body: 'b' });
		const v = await r.admin();
		expect(v).toMatchObject({ latest: 1, seenLatest: 1, total: 2 });
		expect(v.users).toEqual([
			{ username: 'amy', version: 0 },
			{ username: 'bob', version: 1 }
		]);
	});
	it('refuses to delete when there is nothing', async () => {
		await expect(new Releases(new MemoryReleaseStore()).removeLatest()).rejects.toThrow(ReleaseInvalidError);
	});
});
