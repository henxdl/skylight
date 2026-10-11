import { beforeEach, describe, expect, it } from 'vitest';
import type { FeedbackImageMeta, FeedbackImageRecord, FeedbackRecord, FeedbackStatus, FeedbackStore } from '@skylight/ports';
import {
	FEEDBACK_MAX_LENGTH,
	Feedback,
	FeedbackInvalidError,
	FeedbackNotFoundError,
	parseImages,
	parseReply,
	parseSubmission
} from './feedback.js';
import { FEEDBACK_IMAGE_MAX_BYTES, sniffImage } from './images.js';

// in-memory stand-in for SqlFeedbackStore, same semantics
class MemoryFeedbackStore implements FeedbackStore {
	rows: FeedbackRecord[] = [];
	imgs = new Map<string, FeedbackImageRecord[]>();
	async migrate() {}
	async insert(r: Omit<FeedbackRecord, 'reply'>) {
		this.rows.push({ ...r, reply: null });
	}
	async insertImages(id: string, images: readonly FeedbackImageRecord[]) {
		this.imgs.set(id, [...images]);
	}
	async imageMeta(ids: readonly string[]): Promise<FeedbackImageMeta[]> {
		return ids.flatMap((id) => (this.imgs.get(id) ?? []).map((m, pos) => ({ feedbackId: id, pos, mime: m.mime })));
	}
	async image(id: string, pos: number) {
		return this.imgs.get(id)?.[pos] ?? null;
	}
	async setReply(id: string, text: string, at: number) {
		const r = this.rows.find((x) => x.id === id);
		if (r) r.reply = { text, at, seenAt: null };
	}
	async markReplySeen(id: string, at: number) {
		const r = this.rows.find((x) => x.id === id);
		if (r?.reply && r.reply.seenAt === null) r.reply.seenAt = at;
	}
	async repliesFor(userId: string) {
		return this.rows.filter((r) => r.userId === userId && r.reply).sort((a, b) => b.reply!.at - a.reply!.at);
	}
	async repliesForGuest(name: string) {
		return this.rows.filter((r) => r.guestName === name && r.reply).sort((a, b) => b.reply!.at - a.reply!.at);
	}
	async list(limit: number) {
		return [...this.rows].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
	}
	async get(id: string) {
		return this.rows.find((r) => r.id === id) ?? null;
	}
	async setStatus(id: string, status: FeedbackStatus) {
		const r = this.rows.find((x) => x.id === id);
		if (r) r.status = status;
	}
	async remove(id: string) {
		this.rows = this.rows.filter((r) => r.id !== id);
		this.imgs.delete(id);
	}
}

const ACCOUNTS: Record<string, string> = { u1: 'student@example.test', u2: 'other@example.test' };
const SECRET = 'test-session-secret';
const GUEST = { guestName: 's123456' };
let store: MemoryFeedbackStore;
let svc: Feedback;
let clock: number;
let ids: number;

beforeEach(() => {
	store = new MemoryFeedbackStore();
	clock = 1_000;
	ids = 0;
	svc = new Feedback(store, {
		usernameOf: async (id) => ACCOUNTS[id] ?? null,
		guestSecret: SECRET,
		now: () => clock,
		newId: () => `fb${++ids}`
	});
});

describe('parseSubmission', () => {
	const ok = { message: 'The grid is hard to read', category: 'idea' };

	it('trims the message and keeps the category', () => {
		expect(parseSubmission({ ...ok, message: '  padded  ' })).toEqual({
			category: 'idea',
			message: 'padded'
		});
	});

	it('rejects a missing or blank message', () => {
		expect(() => parseSubmission({ category: 'bug' })).toThrow(FeedbackInvalidError);
		expect(() => parseSubmission({ message: '   \n\t ', category: 'bug' })).toThrow(
			FeedbackInvalidError
		);
		expect(() => parseSubmission({ message: 42, category: 'bug' })).toThrow(FeedbackInvalidError);
	});

	it('accepts exactly the maximum length and rejects one more character', () => {
		expect(
			parseSubmission({ ...ok, message: 'a'.repeat(FEEDBACK_MAX_LENGTH) }).message
		).toHaveLength(FEEDBACK_MAX_LENGTH);
		expect(() => parseSubmission({ ...ok, message: 'a'.repeat(FEEDBACK_MAX_LENGTH + 1) })).toThrow(
			FeedbackInvalidError
		);
	});

	it('accepts only bug, idea or other as a category', () => {
		for (const category of ['bug', 'idea', 'other'])
			expect(parseSubmission({ ...ok, category }).category).toBe(category);
		expect(() => parseSubmission({ ...ok, category: 'praise' })).toThrow(FeedbackInvalidError);
		expect(() => parseSubmission({ message: 'x' })).toThrow(FeedbackInvalidError);
	});

	it('ignores an anonymous flag, there is no anonymous option any more', () => {
		expect(parseSubmission({ ...ok, anonymous: true } as { message: string })).toEqual({ category: 'idea', message: ok.message });
	});
});

describe('parseReply', () => {
	it('trims, and rejects blank or over-long text', () => {
		expect(parseReply('  thanks  ')).toBe('thanks');
		expect(() => parseReply('   ')).toThrow(FeedbackInvalidError);
		expect(() => parseReply(7)).toThrow(FeedbackInvalidError);
		expect(() => parseReply('a'.repeat(FEEDBACK_MAX_LENGTH + 1))).toThrow(FeedbackInvalidError);
	});
});

describe('Feedback.submit', () => {
	const body = { message: 'Grades page crashed on save', category: 'bug' };

	it('stores the account id for a signed-in submission', async () => {
		const id = await svc.submit(body, { userId: 'u1' });
		expect(store.rows).toEqual([
			{
				id,
				userId: 'u1',
				guestName: null,
				category: 'bug',
				message: 'Grades page crashed on save',
				status: 'new',
				createdAt: 1_000,
				reply: null
			}
		]);
	});

	it('stores a guest submission under its skyward username, with no account id', async () => {
		await svc.submit(body, GUEST);
		expect(store.rows[0]).toMatchObject({ userId: null, guestName: 's123456' });
	});

	it('stores nothing and throws on invalid input', async () => {
		await expect(svc.submit({ message: '', category: 'bug' }, { userId: 'u1' })).rejects.toThrow(
			FeedbackInvalidError
		);
		expect(store.rows).toHaveLength(0);
	});
});

describe('Feedback.list (admin)', () => {
	it('lists newest first, with the account username or the guest skyward username', async () => {
		await svc.submit({ message: 'old', category: 'idea' }, { userId: 'u1' });
		clock = 2_000;
		await svc.submit({ message: 'new', category: 'other' }, GUEST);
		const list = await svc.list();
		expect(list.map((f) => f.message)).toEqual(['new', 'old']);
		expect(list[0]).toMatchObject({ from: 'guest', username: 's123456', category: 'other' });
		expect(list[1]).toMatchObject({ from: 'account', username: 'student@example.test', category: 'idea' });
	});

	it('shows a guest row from before guest tokens as unknown', async () => {
		store.rows.push({ id: 'old', userId: null, guestName: null, category: 'bug', message: 'm', status: 'new', createdAt: 5, reply: null });
		const [only] = await svc.list();
		expect(only).toMatchObject({ from: 'unknown', username: null });
	});

	it('looks up each account once, even with several entries from it', async () => {
		let lookups = 0;
		svc = new Feedback(store, {
			usernameOf: async (id) => {
				lookups++;
				return ACCOUNTS[id] ?? null;
			},
			now: () => clock,
			newId: () => `x${++ids}`
		});
		await svc.submit({ message: 'a', category: 'bug' }, { userId: 'u1' });
		await svc.submit({ message: 'b', category: 'bug' }, { userId: 'u1' });
		const list = await svc.list();
		expect(list.map((f) => f.username)).toEqual(['student@example.test', 'student@example.test']);
		expect(lookups).toBe(1);
	});

	it('shows no username when the account can no longer be found', async () => {
		store.rows.push({
			id: 'ghost',
			userId: 'gone',
			guestName: null,
			category: 'bug',
			message: 'm',
			status: 'new',
			createdAt: 5,
			reply: null
		});
		const [only] = await svc.list();
		expect(only).toMatchObject({ from: 'unknown', username: null });
	});
});

describe('Feedback.setStatus and remove (admin)', () => {
	beforeEach(async () => {
		await svc.submit({ message: 'first', category: 'bug' }, GUEST);
		await svc.submit({ message: 'second', category: 'idea' }, GUEST);
	});

	it('marks an item read and then resolved', async () => {
		await svc.setStatus('fb1', 'read');
		expect(store.rows.find((r) => r.id === 'fb1')?.status).toBe('read');
		await svc.setStatus('fb1', 'resolved');
		expect(store.rows.find((r) => r.id === 'fb1')?.status).toBe('resolved');
	});

	it('rejects an unknown status', async () => {
		await expect(svc.setStatus('fb1', 'closed' as FeedbackStatus)).rejects.toThrow(
			FeedbackInvalidError
		);
		expect(store.rows.find((r) => r.id === 'fb1')?.status).toBe('new');
	});

	it('throws not-found for a missing id, without touching anything else', async () => {
		await expect(svc.setStatus('nope', 'read')).rejects.toThrow(FeedbackNotFoundError);
		await expect(svc.remove('nope')).rejects.toThrow(FeedbackNotFoundError);
		expect(store.rows).toHaveLength(2);
	});

	it('deletes only the one item', async () => {
		await svc.remove('fb1');
		expect(store.rows.map((r) => r.id)).toEqual(['fb2']);
	});
});

describe('replies', () => {
	beforeEach(async () => {
		await svc.submit({ message: 'grid is hard to read', category: 'idea' }, { userId: 'u1' });
		await svc.submit({ message: 'guest note', category: 'other' }, GUEST);
	});

	it('stores a reply, shows it in the admin list and to the sender as unseen', async () => {
		clock = 5_000;
		await svc.reply('fb1', '  Fixed, thanks.  ');
		expect((await svc.list()).find((f) => f.id === 'fb1')?.reply).toEqual({ text: 'Fixed, thanks.', at: 5_000, seen: false, seenAt: null });
		expect(await svc.replies({ userId: 'u1' })).toEqual([
			{ id: 'fb1', category: 'idea', message: 'grid is hard to read', reply: 'Fixed, thanks.', at: 5_000, seen: false }
		]);
		expect(await svc.replies({ userId: 'u2' })).toEqual([]);
	});

	it('replies to a guest entry, only that guest sees it and only they can mark it seen', async () => {
		clock = 6_000;
		await svc.reply('fb2', 'Thanks for the note.');
		expect(await svc.replies(GUEST)).toEqual([
			{ id: 'fb2', category: 'other', message: 'guest note', reply: 'Thanks for the note.', at: 6_000, seen: false }
		]);
		expect(await svc.replies({ guestName: 's654321' })).toEqual([]);
		expect(await svc.replies({ userId: 'u1' })).toEqual([]);
		await expect(svc.markSeen({ guestName: 's654321' }, 'fb2')).rejects.toThrow(FeedbackNotFoundError);
		await expect(svc.markSeen({ userId: 'u1' }, 'fb2')).rejects.toThrow(FeedbackNotFoundError);
		await svc.markSeen(GUEST, 'fb2');
		expect((await svc.replies(GUEST))[0]?.seen).toBe(true);
	});

	it('cannot reply to an entry with no sender, a blank reply or a missing id', async () => {
		store.rows.push({ id: 'old', userId: null, guestName: null, category: 'bug', message: 'm', status: 'new', createdAt: 5, reply: null });
		await expect(svc.reply('old', 'hi')).rejects.toThrow(FeedbackInvalidError);
		await expect(svc.reply('fb1', '  ')).rejects.toThrow(FeedbackInvalidError);
		await expect(svc.reply('nope', 'hi')).rejects.toThrow(FeedbackNotFoundError);
	});

	it('marks seen only for the sender', async () => {
		await svc.reply('fb1', 'one');
		await expect(svc.markSeen({ userId: 'u2' }, 'fb1')).rejects.toThrow(FeedbackNotFoundError);
		await expect(svc.markSeen(GUEST, 'fb1')).rejects.toThrow(FeedbackNotFoundError);
		await svc.markSeen({ userId: 'u1' }, 'fb1');
		expect((await svc.replies({ userId: 'u1' }))[0]?.seen).toBe(true);
	});

	it('takes one reply per entry, a second is refused and the first stays', async () => {
		await svc.reply('fb1', 'one');
		await expect(svc.reply('fb1', 'two')).rejects.toThrow(FeedbackInvalidError);
		expect((await svc.replies({ userId: 'u1' }))[0]).toMatchObject({ reply: 'one', seen: false });
	});
});

// first bytes of each format, padded so it has some body
const bytesOf = (head: number[], len = 64): Uint8Array => Uint8Array.from({ length: len }, (_, i) => head[i] ?? 0);
const b64 = (b: Uint8Array): string => btoa(b.reduce((acc, v) => acc + String.fromCharCode(v), ''));
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const png = { mime: 'image/png', data: b64(bytesOf(PNG)) };

describe('sniffImage', () => {
	it('recognises png, jpeg, gif and webp by their first bytes', () => {
		expect(sniffImage(bytesOf(PNG))).toBe('image/png');
		expect(sniffImage(bytesOf(JPEG))).toBe('image/jpeg');
		expect(sniffImage(bytesOf(GIF))).toBe('image/gif');
		expect(sniffImage(bytesOf(WEBP))).toBe('image/webp');
	});

	it('refuses svg, html, empty and truncated input', () => {
		expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
		expect(sniffImage(new TextEncoder().encode('<html><script>alert(1)</script>'))).toBeNull();
		expect(sniffImage(new Uint8Array())).toBeNull();
		expect(sniffImage(Uint8Array.from(PNG.slice(0, 4)))).toBeNull();
		expect(sniffImage(bytesOf([0x52, 0x49, 0x46, 0x46]))).toBeNull();
	});
});

describe('parseImages', () => {
	it('takes nothing as no images', () => {
		expect(parseImages(undefined)).toEqual([]);
		expect(parseImages([])).toEqual([]);
	});

	it('keeps a valid image of each type', () => {
		const all = [
			png,
			{ mime: 'image/jpeg', data: b64(bytesOf(JPEG)) },
			{ mime: 'image/gif', data: b64(bytesOf(GIF)) }
		];
		expect(parseImages(all)).toEqual(all);
		expect(parseImages([{ mime: 'image/webp', data: b64(bytesOf(WEBP)) }])).toHaveLength(1);
	});

	it('rejects a fourth image', () => {
		expect(parseImages([png, png, png])).toHaveLength(3);
		expect(() => parseImages([png, png, png, png])).toThrow(FeedbackInvalidError);
	});

	it('rejects a declared type that is not allowed, even when the bytes are a real image', () => {
		expect(() => parseImages([{ mime: 'image/svg+xml', data: png.data }])).toThrow(FeedbackInvalidError);
		expect(() => parseImages([{ data: png.data }])).toThrow(FeedbackInvalidError);
	});

	it('does not trust the declared type, bytes that are not that image are refused', () => {
		expect(() => parseImages([{ mime: 'image/png', data: b64(bytesOf(JPEG)) }])).toThrow(FeedbackInvalidError);
		const html = btoa('<script>alert(1)</script>');
		expect(() => parseImages([{ mime: 'image/png', data: html }])).toThrow(FeedbackInvalidError);
	});

	it('rejects bad base64, empty data and non-array input', () => {
		expect(() => parseImages([{ mime: 'image/png', data: '***not base64***' }])).toThrow(FeedbackInvalidError);
		expect(() => parseImages([{ mime: 'image/png', data: '' }])).toThrow(FeedbackInvalidError);
		expect(() => parseImages('nope')).toThrow(FeedbackInvalidError);
		expect(() => parseImages([null])).toThrow(FeedbackInvalidError);
	});

	it('accepts exactly the size cap and rejects one byte more', () => {
		const at = { mime: 'image/png', data: b64(bytesOf(PNG, FEEDBACK_IMAGE_MAX_BYTES)) };
		expect(parseImages([at])).toHaveLength(1);
		const over = { mime: 'image/png', data: b64(bytesOf(PNG, FEEDBACK_IMAGE_MAX_BYTES + 1)) };
		expect(() => parseImages([over])).toThrow(FeedbackInvalidError);
	});
});

describe('Feedback images', () => {
	it('stores images with the entry, lists them without bytes and serves the bytes by position', async () => {
		const id = await svc.submit({ message: 'see attached', category: 'bug', images: [png] }, GUEST);
		const [only] = await svc.list();
		expect(only?.images).toEqual([{ pos: 0, mime: 'image/png' }]);
		const got = await svc.image(id, 0);
		expect(got?.mime).toBe('image/png');
		expect(got?.bytes).toEqual(bytesOf(PNG));
		expect(await svc.image(id, 1)).toBeNull();
	});

	it('stores nothing when an image is invalid', async () => {
		await expect(
			svc.submit({ message: 'm', category: 'bug', images: [{ mime: 'image/png', data: btoa('x') }] }, { userId: 'u1' })
		).rejects.toThrow(FeedbackInvalidError);
		expect(store.rows).toHaveLength(0);
	});

	it('removes the images with the entry', async () => {
		const id = await svc.submit({ message: 'm', category: 'bug', images: [png] }, GUEST);
		await svc.remove(id);
		expect(await svc.image(id, 0)).toBeNull();
	});
});

describe('Feedback guest tokens', () => {
	it('round-trips a token to the normalised skyward username', async () => {
		const t = await svc.guestToken('  S123456@k12.planoisd.net ');
		expect(await svc.guestName(t)).toBe('s123456');
	});

	it('refuses everything without a guest secret configured', async () => {
		const bare = new Feedback(store, { usernameOf: async () => null, now: () => clock });
		expect(await bare.guestToken('s123456')).toBeNull();
		expect(await bare.guestName(await svc.guestToken('s123456'))).toBeNull();
	});
});
