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

export type FeedbackInvalidCode = 'empty' | 'too-long' | 'bad-category' | 'bad-status';

const MESSAGES: Record<FeedbackInvalidCode, string> = {
	empty: 'Please write a message.',
	'too-long': `Keep it to ${FEEDBACK_MAX_LENGTH} characters or fewer.`,
	'bad-category': 'Pick a category.',
	'bad-status': 'Unknown status.'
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
	anonymous: boolean;
}

// account id only when signed in and not anonymous
export function storedUserId(anonymous: boolean, userId: string | null): string | null {
	return anonymous || userId === null ? null : userId;
}

// only a literal true means anonymous
export function parseSubmission(input: {
	message?: unknown;
	category?: unknown;
	anonymous?: unknown;
}): Submission {
	const message = typeof input.message === 'string' ? input.message.trim() : '';
	if (!message) throw new FeedbackInvalidError('empty');
	if (message.length > FEEDBACK_MAX_LENGTH) throw new FeedbackInvalidError('too-long');
	const category = FEEDBACK_CATEGORIES.find((c) => c === input.category);
	if (!category) throw new FeedbackInvalidError('bad-category');
	return { category, message, anonymous: input.anonymous === true };
}

export interface FeedbackView {
	id: string;
	category: FeedbackCategory;
	message: string;
	status: FeedbackStatus;
	createdAt: number;
	anonymous: boolean;
	// null for anonymous entries; also null if the account can no longer be found
	username: string | null;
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

	// guests have no account, so always anonymous
	async submit(
		input: { message?: unknown; category?: unknown; anonymous?: unknown },
		sender: { userId: string | null }
	): Promise<string> {
		const s = parseSubmission(input);
		const id = this.#cfg.newId?.() ?? crypto.randomUUID();
		await this.#store.insert({
			id,
			userId: storedUserId(s.anonymous, sender.userId),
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
			username
		};
	}
}
