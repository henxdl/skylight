import type {
	FeedbackCategory,
	FeedbackRecord,
	FeedbackStatus,
	FeedbackStore
} from '@skylight/ports';

export const FEEDBACK_MAX_LENGTH = 2000;
export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = ['bug', 'idea', 'other'];
export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = ['new', 'read', 'resolved'];
// the admin list shows the newest this many, no paging yet
const ADMIN_LIST_LIMIT = 200;

export type FeedbackInvalidCode =
	| 'empty'
	| 'too-long'
	| 'bad-category'
	| 'bad-status'
	| 'no-recipient'
	| 'already-replied';

const MESSAGES: Record<FeedbackInvalidCode, string> = {
	empty: 'Please write a message.',
	'too-long': `Keep it to ${FEEDBACK_MAX_LENGTH} characters or fewer.`,
	'bad-category': 'Pick a category.',
	'bad-status': 'Unknown status.',
	'no-recipient': 'That entry has no account to reply to.',
	'already-replied': 'That entry already has a reply.'
};

export class FeedbackInvalidError extends Error {
	override readonly name = 'FeedbackInvalidError';
	constructor(readonly code: FeedbackInvalidCode) {
		super(MESSAGES[code]);
	}
}

export class FeedbackNotFoundError extends Error {
	override readonly name = 'FeedbackNotFoundError';
	constructor() {
		super('Not found.');
	}
}

export interface Submission {
	category: FeedbackCategory;
	message: string;
}

export function parseSubmission(input: { message?: unknown; category?: unknown }): Submission {
	const message = typeof input.message === 'string' ? input.message.trim() : '';
	if (!message) throw new FeedbackInvalidError('empty');
	if (message.length > FEEDBACK_MAX_LENGTH) throw new FeedbackInvalidError('too-long');
	const category = FEEDBACK_CATEGORIES.find((c) => c === input.category);
	if (!category) throw new FeedbackInvalidError('bad-category');
	return { category, message };
}

// a reply is plain text from the admin, same cap as a message
export function parseReply(input: unknown): string {
	const text = typeof input === 'string' ? input.trim() : '';
	if (!text) throw new FeedbackInvalidError('empty');
	if (text.length > FEEDBACK_MAX_LENGTH) throw new FeedbackInvalidError('too-long');
	return text;
}

export interface FeedbackView {
	id: string;
	category: FeedbackCategory;
	message: string;
	status: FeedbackStatus;
	createdAt: number;
	// no account attached: sent as a guest, or the account was deleted
	anonymous: boolean;
	// null for those; also null if the account can no longer be found
	username: string | null;
	reply: { text: string; at: number; seen: boolean; seenAt: number | null } | null; // seenAt is when the sender opened it
}

// what the sender sees: the reply next to their original message, also feeds their activity timeline
export interface ReplyView {
	id: string;
	category: FeedbackCategory;
	message: string;
	reply: string;
	at: number;
	seen: boolean;
}

export interface FeedbackConfig {
	usernameOf: (userId: string) => Promise<string | null>;
	now?: () => number;
	newId?: () => string;
}

export class Feedback {
	readonly #store: FeedbackStore;
	readonly #cfg: FeedbackConfig;

	constructor(store: FeedbackStore, cfg: FeedbackConfig) {
		this.#store = store;
		this.#cfg = cfg;
	}

	// guests have no account, so theirs is stored without one
	async submit(
		input: { message?: unknown; category?: unknown },
		sender: { userId: string | null }
	): Promise<string> {
		const s = parseSubmission(input);
		const id = this.#cfg.newId?.() ?? crypto.randomUUID();
		await this.#store.insert({
			id,
			userId: sender.userId,
			category: s.category,
			message: s.message,
			status: 'new',
			createdAt: (this.#cfg.now ?? Date.now)()
		});
		return id;
	}

	async list(): Promise<FeedbackView[]> {
		const rows = await this.#store.list(ADMIN_LIST_LIMIT);
		const ids = [...new Set(rows.map((r) => r.userId).filter((u): u is string => u !== null))];
		const names = new Map(
			await Promise.all(ids.map(async (id) => [id, await this.#cfg.usernameOf(id)] as const))
		);
		return rows.map((r) => this.#view(r, r.userId === null ? null : (names.get(r.userId) ?? null)));
	}

	// status comes straight from a request body, so it's narrowed here rather than trusted
	async setStatus(id: string, status: unknown): Promise<void> {
		const next = FEEDBACK_STATUSES.find((s) => s === status);
		if (!next) throw new FeedbackInvalidError('bad-status');
		await this.#existing(id);
		await this.#store.setStatus(id, next);
	}

	async reply(id: string, text: unknown): Promise<void> {
		const body = parseReply(text);
		const r = await this.#existing(id);
		if (r.userId === null) throw new FeedbackInvalidError('no-recipient');
		// one reply per entry, no editing it afterward
		if (r.reply) throw new FeedbackInvalidError('already-replied');
		await this.#store.setReply(id, body, (this.#cfg.now ?? Date.now)());
	}

	async replies(userId: string): Promise<ReplyView[]> {
		const rows = await this.#store.repliesFor(userId);
		return rows.flatMap((r) =>
			r.reply
				? [{ id: r.id, category: r.category, message: r.message, reply: r.reply.text, at: r.reply.at, seen: r.reply.seenAt !== null }]
				: []
		);
	}

	// only the sender can mark it, anyone else gets the same not-found as a missing id
	async markSeen(userId: string, id: string): Promise<void> {
		const r = await this.#existing(id);
		if (r.userId !== userId) throw new FeedbackNotFoundError();
		await this.#store.markReplySeen(id, (this.#cfg.now ?? Date.now)());
	}

	async remove(id: string): Promise<void> {
		await this.#existing(id);
		await this.#store.remove(id);
	}

	async #existing(id: string): Promise<FeedbackRecord> {
		const r = await this.#store.get(id);
		if (!r) throw new FeedbackNotFoundError();
		return r;
	}

	#view(r: FeedbackRecord, username: string | null): FeedbackView {
		return {
			id: r.id,
			category: r.category,
			message: r.message,
			status: r.status,
			createdAt: r.createdAt,
			anonymous: r.userId === null,
			username,
			reply: r.reply ? { text: r.reply.text, at: r.reply.at, seen: r.reply.seenAt !== null, seenAt: r.reply.seenAt } : null
		};
	}
}
