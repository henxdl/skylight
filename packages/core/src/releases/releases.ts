// versioned release alerts, admin publishes one, each user is shown only the latest they haven't dismissed
import type { ReleaseRecord, ReleaseStore } from '@skylight/ports';

export const RELEASE_TITLE_MAX = 120;
export const RELEASE_BODY_MAX = 2000;

export type ReleaseInvalidCode = 'empty-title' | 'empty-body' | 'title-too-long' | 'body-too-long' | 'no-release';

const MESSAGES: Record<ReleaseInvalidCode, string> = {
	'empty-title': 'Please write a title.',
	'empty-body': 'Please write a message.',
	'title-too-long': `Keep the title to ${RELEASE_TITLE_MAX} characters or fewer.`,
	'body-too-long': `Keep the message to ${RELEASE_BODY_MAX} characters or fewer.`,
	'no-release': 'There is no release to delete.'
};

export class ReleaseInvalidError extends Error {
	override readonly name = 'ReleaseInvalidError';
	constructor(readonly code: ReleaseInvalidCode) {
		super(MESSAGES[code]);
	}
}

export interface ReleaseInput {
	title: string;
	body: string;
}

export function parseRelease(input: { title?: unknown; body?: unknown }): ReleaseInput {
	const title = typeof input.title === 'string' ? input.title.trim() : '';
	const body = typeof input.body === 'string' ? input.body.trim() : '';
	if (!title) throw new ReleaseInvalidError('empty-title');
	if (title.length > RELEASE_TITLE_MAX) throw new ReleaseInvalidError('title-too-long');
	if (!body) throw new ReleaseInvalidError('empty-body');
	if (body.length > RELEASE_BODY_MAX) throw new ReleaseInvalidError('body-too-long');
	return { title, body };
}

// only ever the newest release, and only when the user hasn't seen it
export function releaseToShow(latest: ReleaseRecord | null, seen: number): ReleaseRecord | null {
	return latest && seen < latest.version ? latest : null;
}

// accounts made after a release start out as having seen it, so they aren't greeted with old news
export function effectiveSeen(
	seen: number | null,
	userCreatedAt: number,
	releases: readonly ReleaseRecord[]
): number {
	const base = releases.reduce((m, r) => (r.createdAt <= userCreatedAt ? Math.max(m, r.version) : m), 0);
	return Math.max(seen ?? 0, base);
}

export interface ReleaseView {
	version: number;
	title: string;
	body: string;
	createdAt: number;
}

export interface ReleaseUserView {
	username: string;
	version: number;
}

export interface ReleaseAdminView {
	releases: ReleaseView[]; // newest first
	latest: number; // 0 when none
	seenLatest: number;
	total: number;
	users: ReleaseUserView[]; // lowest seen version first
}

const toView = (r: ReleaseRecord): ReleaseView => ({
	version: r.version,
	title: r.title,
	body: r.body,
	createdAt: r.createdAt
});

export class Releases {
	readonly #store: ReleaseStore;
	readonly #now: () => number;

	constructor(store: ReleaseStore, now: () => number = Date.now) {
		this.#store = store;
		this.#now = now;
	}

	// version is latest + 1, so the first release is 1
	async publish(input: { title?: unknown; body?: unknown }): Promise<ReleaseView> {
		const r = parseRelease(input);
		const latest = await this.#store.latest();
		const rec: ReleaseRecord = { version: (latest?.version ?? 0) + 1, ...r, createdAt: this.#now() };
		await this.#store.insert(rec);
		return toView(rec);
	}

	// only the latest can go, so the numbers stay contiguous
	async removeLatest(): Promise<void> {
		const latest = await this.#store.latest();
		if (!latest) throw new ReleaseInvalidError('no-release');
		await this.#store.remove(latest.version);
	}

	async pending(userId: string, userCreatedAt: number): Promise<ReleaseView | null> {
		const releases = await this.#store.list();
		const seen = effectiveSeen(await this.#store.seenVersion(userId), userCreatedAt, releases);
		const r = releaseToShow(releases[0] ?? null, seen);
		return r && toView(r);
	}

	async markSeen(userId: string): Promise<void> {
		const latest = await this.#store.latest();
		if (latest) await this.#store.setSeen(userId, latest.version);
	}

	async admin(): Promise<ReleaseAdminView> {
		const [releases, rows] = await Promise.all([this.#store.list(), this.#store.seenRows()]);
		const latest = releases[0]?.version ?? 0;
		const users = rows
			.map((u) => ({ username: u.username, version: effectiveSeen(u.seen, u.userCreatedAt, releases) }))
			.sort((a, b) => a.version - b.version || a.username.localeCompare(b.username));
		return {
			releases: releases.map(toView),
			latest,
			seenLatest: users.filter((u) => u.version >= latest).length,
			total: users.length,
			users
		};
	}
}
