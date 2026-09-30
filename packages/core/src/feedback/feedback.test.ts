import { beforeEach, describe, expect, it } from 'vitest';
import type { FeedbackRecord, FeedbackStatus, FeedbackStore } from '@skylight/ports';
import {
	FEEDBACK_MAX_LENGTH,
	Feedback,
	FeedbackInvalidError,
	FeedbackNotFoundError,
	parseReply,
	parseSubmission
} from './feedback.js';

// in-memory stand-in for SqlFeedbackStore, same semantics
class MemoryFeedbackStore implements FeedbackStore {
	rows: FeedbackRecord[] = [];
	async migrate() {}
	async insert(r: Omit<FeedbackRecord, 'reply'>) {
		this.rows.push({ ...r, reply: null });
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
	}
}

const ACCOUNTS: Record<string, string> = { u1: 'student@example.test', u2: 'other@example.test' };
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
				category: 'bug',
				message: 'Grades page crashed on save',
				status: 'new',
				createdAt: 1_000,
				reply: null
			}
		]);
	});

	it('stores a guest submission without an id', async () => {
		await svc.submit(body, { userId: null });
		expect(store.rows[0]?.userId).toBeNull();
	});

	it('stores nothing and throws on invalid input', async () => {
		await expect(svc.submit({ message: '', category: 'bug' }, { userId: 'u1' })).rejects.toThrow(
			FeedbackInvalidError
		);
		expect(store.rows).toHaveLength(0);
	});
});

describe('Feedback.list (admin)', () => {
	it('lists newest first, shows the username for identified entries and nothing for guests', async () => {
		await svc.submit({ message: 'old', category: 'idea' }, { userId: 'u1' });
		clock = 2_000;
		await svc.submit({ message: 'new', category: 'other' }, { userId: null });
		const list = await svc.list();
		expect(list.map((f) => f.message)).toEqual(['new', 'old']);
		expect(list[0]).toMatchObject({ anonymous: true, username: null, category: 'other' });
		expect(list[1]).toMatchObject({
			anonymous: false,
			username: 'student@example.test',
			category: 'idea'
		});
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
			category: 'bug',
			message: 'm',
			status: 'new',
			createdAt: 5,
			reply: null
		});
		const [only] = await svc.list();
		expect(only).toMatchObject({ anonymous: false, username: null });
	});
});

describe('Feedback.setStatus and remove (admin)', () => {
	beforeEach(async () => {
		await svc.submit({ message: 'first', category: 'bug' }, { userId: null });
		await svc.submit({ message: 'second', category: 'idea' }, { userId: null });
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
		await svc.submit({ message: 'guest note', category: 'other' }, { userId: null });
	});

	it('stores a reply, shows it in the admin list and to the sender as unseen', async () => {
		clock = 5_000;
		await svc.reply('fb1', '  Fixed, thanks.  ');
		expect((await svc.list()).find((f) => f.id === 'fb1')?.reply).toEqual({ text: 'Fixed, thanks.', at: 5_000, seen: false, seenAt: null });
		expect(await svc.replies('u1')).toEqual([
			{ id: 'fb1', category: 'idea', message: 'grid is hard to read', reply: 'Fixed, thanks.', at: 5_000, seen: false }
		]);
		expect(await svc.replies('u2')).toEqual([]);
	});

	it('cannot reply to a guest entry, a blank reply or a missing id', async () => {
		await expect(svc.reply('fb2', 'hi')).rejects.toThrow(FeedbackInvalidError);
		await expect(svc.reply('fb1', '  ')).rejects.toThrow(FeedbackInvalidError);
		await expect(svc.reply('nope', 'hi')).rejects.toThrow(FeedbackNotFoundError);
	});

	it('marks seen only for the sender', async () => {
		await svc.reply('fb1', 'one');
		await expect(svc.markSeen('u2', 'fb1')).rejects.toThrow(FeedbackNotFoundError);
		await svc.markSeen('u1', 'fb1');
		expect((await svc.replies('u1'))[0]?.seen).toBe(true);
	});

	it('takes one reply per entry, a second is refused and the first stays', async () => {
		await svc.reply('fb1', 'one');
		await expect(svc.reply('fb1', 'two')).rejects.toThrow(FeedbackInvalidError);
		expect((await svc.replies('u1'))[0]).toMatchObject({ reply: 'one', seen: false });
	});
});
