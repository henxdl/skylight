import type {
	FeedbackCategory,
	FeedbackImageRecord,
	FeedbackRecord,
	FeedbackStatus,
	FeedbackStore
} from '@skylight/ports';
import { FEEDBACK_IMAGE_MAX_BYTES, FEEDBACK_IMAGE_MIMES, FEEDBACK_MAX_IMAGES, sniffImage } from './images.js';
import { guestPasswordMatches, readGuestToken, signGuestToken, verifyGuestToken } from './guest-token.js';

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
	| 'already-replied'
	| 'too-many-images'
	| 'bad-image'
	| 'image-too-large';

const MESSAGES: Record<FeedbackInvalidCode, string> = {
	empty: 'Please write a message.',
	'too-long': `Keep it to ${FEEDBACK_MAX_LENGTH} characters or fewer.`,
	'bad-category': 'Pick a category.',
	'bad-status': 'Unknown status.',
	'no-recipient': 'That entry has no sender to reply to.',
	'already-replied': 'That entry already has a reply.',
	'too-many-images': `Attach up to ${FEEDBACK_MAX_IMAGES} images.`,
	'bad-image': 'Only png, jpeg, webp and gif images can be attached.',
	'image-too-large': 'That image is too large.'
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

// each entry is { mime, data } with data as base64, stored with the type found from its bytes
export function parseImages(input: unknown): FeedbackImageRecord[] {
	if (input == null) return [];
	if (!Array.isArray(input)) throw new FeedbackInvalidError('bad-image');
	if (input.length > FEEDBACK_MAX_IMAGES) throw new FeedbackInvalidError('too-many-images');
	// 4 base64 chars per 3 bytes, plus padding
	const maxChars = Math.ceil(FEEDBACK_IMAGE_MAX_BYTES / 3) * 4;
	return input.map((raw: unknown) => {
		const it = raw && typeof raw === 'object' ? (raw as { mime?: unknown; data?: unknown }) : {};
		if (typeof it.data !== 'string' || !FEEDBACK_IMAGE_MIMES.some((m) => m === it.mime)) throw new FeedbackInvalidError('bad-image');
		if (it.data.length > maxChars) throw new FeedbackInvalidError('image-too-large');
		const bytes = fromB64(it.data);
		if (!bytes || bytes.length === 0) throw new FeedbackInvalidError('bad-image');
		if (bytes.length > FEEDBACK_IMAGE_MAX_BYTES) throw new FeedbackInvalidError('image-too-large');
		const mime = sniffImage(bytes);
		if (!mime || mime !== it.mime) throw new FeedbackInvalidError('bad-image');
		return { mime, data: it.data };
	});
}

function fromB64(data: string): Uint8Array | null {
	try {
		return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}

// a reply is plain text from the admin, same cap as a message
export function parseReply(input: unknown): string {
	const text = typeof input === 'string' ? input.trim() : '';
	if (!text) throw new FeedbackInvalidError('empty');
	if (text.length > FEEDBACK_MAX_LENGTH) throw new FeedbackInvalidError('too-long');
	return text;
}

// an account by id, or a guest by the skyward username their guest token proved
export type FeedbackSender = { userId: string } | { guestName: string };

export interface FeedbackView {
	id: string;
	category: FeedbackCategory;
	message: string;
	status: FeedbackStatus;
	createdAt: number;
	// unknown: the account was deleted, or a guest row from before guest tokens; those can't be replied to
	from: 'account' | 'guest' | 'unknown';
	// skylight username for accounts, skyward username for guests, null when unknown
	username: string | null;
	images: { pos: number; mime: string }[];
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
	/** signs guest tokens, unset means guests can't send feedback at all */
	guestSecret?: string;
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

	// minted after a guest sync succeeds, so only someone who signed in to skyward as that name holds one
	async guestToken(skywardUsername: string, password?: string): Promise<string | null> {
		if (!this.#cfg.guestSecret) return null;
		return signGuestToken(this.#cfg.guestSecret, skywardUsername, this.#now(), undefined, password);
	}

	async guestName(token: unknown): Promise<string | null> {
		if (!this.#cfg.guestSecret) return null;
		return verifyGuestToken(this.#cfg.guestSecret, token, this.#now());
	}

	// older tokens without a password digest never qualify
	async recentGuest(token: unknown, withinMs: number, password: string): Promise<string | null> {
		const secret = this.#cfg.guestSecret;
		if (!secret) return null;
		const now = this.#now();
		const c = await readGuestToken(secret, token, now);
		if (!c || c.issuedAt < now - withinMs) return null;
		return (await guestPasswordMatches(secret, c, password)) ? c.name : null;
	}

	async submit(input: { message?: unknown; category?: unknown; images?: unknown }, sender: FeedbackSender): Promise<string> {
		const s = parseSubmission(input);
		const images = parseImages(input.images);
		const id = this.#cfg.newId?.() ?? crypto.randomUUID();
		await this.#store.insert({
			id,
			userId: 'userId' in sender ? sender.userId : null,
			guestName: 'guestName' in sender ? sender.guestName : null,
			category: s.category,
			message: s.message,
			status: 'new',
			createdAt: this.#now()
		});
		if (images.length) await this.#store.insertImages(id, images);
		return id;
	}

	async list(): Promise<FeedbackView[]> {
		const rows = await this.#store.list(ADMIN_LIST_LIMIT);
		const ids = [...new Set(rows.map((r) => r.userId).filter((u): u is string => u !== null))];
		const names = new Map(
			await Promise.all(ids.map(async (id) => [id, await this.#cfg.usernameOf(id)] as const))
		);
		const meta = await this.#store.imageMeta(rows.map((r) => r.id));
		return rows.map((r) =>
			this.#view(
				r,
				r.userId === null ? r.guestName : (names.get(r.userId) ?? null),
				meta.filter((m) => m.feedbackId === r.id).map((m) => ({ pos: m.pos, mime: m.mime }))
			)
		);
	}

	// bytes for the admin-only image route
	async image(id: string, pos: number): Promise<{ mime: string; bytes: Uint8Array } | null> {
		const img = await this.#store.image(id, pos);
		const bytes = img && fromB64(img.data);
		return img && bytes ? { mime: img.mime, bytes } : null;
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
		if (r.userId === null && r.guestName === null) throw new FeedbackInvalidError('no-recipient');
		// one reply per entry, no editing it afterward
		if (r.reply) throw new FeedbackInvalidError('already-replied');
		await this.#store.setReply(id, body, this.#now());
	}

	async replies(sender: FeedbackSender): Promise<ReplyView[]> {
		const rows = 'userId' in sender ? await this.#store.repliesFor(sender.userId) : await this.#store.repliesForGuest(sender.guestName);
		return rows.flatMap((r) =>
			r.reply
				? [{ id: r.id, category: r.category, message: r.message, reply: r.reply.text, at: r.reply.at, seen: r.reply.seenAt !== null }]
				: []
		);
	}

	// only the sender can mark it, anyone else gets the same not-found as a missing id
	async markSeen(sender: FeedbackSender, id: string): Promise<void> {
		const r = await this.#existing(id);
		const mine = 'userId' in sender ? r.userId === sender.userId : r.guestName === sender.guestName;
		if (!mine) throw new FeedbackNotFoundError();
		await this.#store.markReplySeen(id, this.#now());
	}

	async remove(id: string): Promise<void> {
		await this.#existing(id);
		await this.#store.remove(id);
	}

	#now(): number {
		return (this.#cfg.now ?? Date.now)();
	}

	async #existing(id: string): Promise<FeedbackRecord> {
		const r = await this.#store.get(id);
		if (!r) throw new FeedbackNotFoundError();
		return r;
	}

	#view(r: FeedbackRecord, username: string | null, images: FeedbackView['images']): FeedbackView {
		return {
			id: r.id,
			category: r.category,
			message: r.message,
			status: r.status,
			createdAt: r.createdAt,
			from: username === null ? 'unknown' : r.userId === null ? 'guest' : 'account',
			username,
			images,
			reply: r.reply ? { text: r.reply.text, at: r.reply.at, seen: r.reply.seenAt !== null, seenAt: r.reply.seenAt } : null
		};
	}
}
