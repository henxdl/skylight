// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
export type Tier = 1 | 2;

export interface UserRecord {
	id: string;
	email: string;
	skywardHash: string;
	salt: string;
	verifier: string;
	iterations: number;
	tier: Tier;
	createdAt: number;
}

export interface KeyRecord {
	userId: string;
	wrapUser: string;
	wrapSrv: string | null;
}

export interface SessionRecord {
	id: string;
	userId: string;
	expiresAt: number;
	revoked: boolean;
}

// checkpoint: tier 2's saved skyward/classlink sign-in, so background runs can skip the full login
export type BlobKind = 'credential' | 'snapshot' | 'activity' | 'checkpoint' | 'whatif' | 'added';

export interface BlobRecord {
	ciphertext: string;
	updatedAt: number;
}

export class SkywardTakenError extends Error {
	constructor() {
		super('An account already exists for that Skyward login.');
		this.name = 'SkywardTakenError';
	}
}

export interface PushSubscriptionRecord {
	endpoint: string;
	p256dh: string;
	auth: string;
	// derived from the user agent at subscribe time, the raw string is never stored
	label: string;
	createdAt: number;
}

// for the admin dashboard; push counts only tier-2 users since dropping to tier 1 removes subscriptions
export interface BackgroundCounts {
	users: number;
	withPush: number;
}

// '' is an account that never picked one, which is the default theme
export interface ThemeCount {
	theme: string;
	n: number;
}

export class EmailTakenError extends Error {
	constructor() {
		super('That email is already registered.');
		this.name = 'EmailTakenError';
	}
}

export interface HandoffRecord {
	idHash: string;
	userId: string;
	ciphertext: string;
	expiresAt: number;
	used: boolean;
}

export interface DeletionRecord {
	userId: string;
	tokenHash: string;
	ciphertext: string;
	deletedAt: number;
	expiresAt: number;
	farewell: boolean;
}

export interface AccountStore {
	createUser(user: UserRecord, keys: KeyRecord): Promise<void>;
	// these three and listUsersByTier never return a soft-deleted user
	findUserByEmail(email: string): Promise<UserRecord | null>;
	findUserBySkywardHash(hash: string): Promise<UserRecord | null>;
	getUser(id: string): Promise<UserRecord | null>;
	getKeys(userId: string): Promise<KeyRecord | null>;
	updateAuth(
		userId: string,
		auth: Pick<UserRecord, 'salt' | 'verifier' | 'iterations'>,
		wrapUser: string
	): Promise<void>;
	// throws EmailTakenError when another account holds the name
	updateUsername(userId: string, username: string): Promise<void>;
	resetAccount(
		userId: string,
		auth: Pick<UserRecord, 'salt' | 'verifier' | 'iterations'>,
		keys: KeyRecord,
		blobs: readonly { kind: BlobKind; ciphertext: string | null }[],
		now: number
	): Promise<void>;
	setTier(userId: string, tier: Tier, keys: KeyRecord): Promise<void>;
	listUsersByTier(tier: Tier): Promise<UserRecord[]>;
	countBackground(): Promise<BackgroundCounts>;
	countThemes(): Promise<ThemeCount[]>;

	putBlob(userId: string, kind: BlobKind, ciphertext: string, now: number): Promise<void>;
	getBlob(userId: string, kind: BlobKind): Promise<BlobRecord | null>;
	deleteBlob(userId: string, kind: BlobKind): Promise<void>;

	addPushSubscription(userId: string, sub: PushSubscriptionRecord): Promise<void>;
	listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]>;
	removePushSubscription(userId: string, endpoint: string): Promise<void>;

	getSettings(userId: string): Promise<Record<string, unknown>>;
	putSettings(userId: string, settings: Record<string, unknown>): Promise<void>;

	createSession(session: SessionRecord): Promise<void>;
	getSession(id: string): Promise<SessionRecord | null>;
	// leaves a revoked session revoked
	extendSession(id: string, expiresAt: number): Promise<void>;
	revokeSession(id: string): Promise<void>;
	revokeUserSessions(userId: string): Promise<void>;

	// also drops expired handoffs, so the table never grows past a couple of minutes of them
	createHandoff(h: HandoffRecord, now: number): Promise<void>;
	getHandoff(idHash: string): Promise<HandoffRecord | null>;
	// marks it used and drops the ciphertext in one statement, false when it was already used or expired
	claimHandoff(idHash: string, now: number): Promise<boolean>;

	audit(userId: string | null, event: string, at: number): Promise<void>;

	// revokes every session and handoff in the same batch
	softDeleteUser(userId: string, d: DeletionRecord): Promise<void>;
	getDeletion(tokenHash: string): Promise<DeletionRecord | null>;
	// drops the row so the user is back, false when it was already used or expired
	claimRestore(tokenHash: string, now: number): Promise<boolean>;
	claimFarewell(tokenHash: string, now: number): Promise<string | null>;
	expiredDeletions(now: number, limit: number): Promise<string[]>;
	deletedHolders(email: string, skywardHash: string): Promise<string[]>;
	deleteUser(userId: string): Promise<void>;
}

export interface RateLimitResult {
	allowed: boolean;
	retryAfterSeconds: number;
}

export interface RateLimiter {
	hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
	// whether one more hit would still be allowed, without counting it
	peek(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

// alltime has one fixed period and is never rolled up
export type AnalyticsScope = 'day' | 'week' | 'month' | 'alltime';

export interface SchoolCount {
	school: string;
	allTime: number;
	week: number;
	month: number;
}

export interface AnalyticsStore {
	migrate(): Promise<void>;
	increment(day: string, event: string, detail: string, n?: number): Promise<void>;
	salt(scope: AnalyticsScope, period: string, fresh: string): Promise<string>;
	see(scope: AnalyticsScope, period: string, kind: string, code: string): Promise<void>;
	countSeen(scope: AnalyticsScope, period: string): Promise<Array<{ kind: string; n: number }>>;
	openPeriods(): Promise<Array<{ scope: AnalyticsScope; period: string }>>;
	close(scope: AnalyticsScope, period: string, day: string): Promise<void>;
	// every student ever, one salted code each; insert-or-ignore, so first_seen is the first day only
	addStudents(codes: readonly string[], day: string): Promise<void>;
	countStudents(): Promise<number>;
	// one row per student with their last active day, older rows get pruned
	touchActive(code: string, day: string): Promise<void>;
	countActive(fromDay: string): Promise<number>;
	pruneActive(fromDay: string): Promise<void>;
	// one row per student code with a normalised school name and last active day, never pruned
	touchSchool(code: string, school: string, day: string): Promise<void>;
	// per school: all time, seen since weekFrom, seen since monthFrom; busiest first
	schoolCounts(weekFrom: string, monthFrom: string, limit: number): Promise<SchoolCount[]>;
	counts(
		fromDay: string,
		toDay: string
	): Promise<Array<{ day: string; event: string; detail: string; n: number }>>;
}

export interface SqlStatement {
	sql: string;
	params?: readonly (string | number | null)[];
}

export interface SqlDriver {
	exec(sql: string): Promise<void>;
	run(sql: string, params?: readonly (string | number | null)[]): Promise<void>;
	all<T>(sql: string, params?: readonly (string | number | null)[]): Promise<T[]>;
	first<T>(sql: string, params?: readonly (string | number | null)[]): Promise<T | null>;
	batch(statements: readonly SqlStatement[]): Promise<void>;
}

export type FeedbackCategory = 'bug' | 'idea' | 'other';
export type FeedbackStatus = 'new' | 'read' | 'resolved';

export interface FeedbackRecord {
	id: string;
	// null for a guest row from before guest mode was removed, or when the account was deleted
	userId: string | null;
	// skyward username of a legacy guest row, null for account rows
	guestName: string | null;
	category: FeedbackCategory;
	message: string;
	status: FeedbackStatus;
	createdAt: number;
	reply: FeedbackReply | null;
}

export interface FeedbackReply {
	text: string;
	at: number;
	// null until the sender has been shown it
	seenAt: number | null;
}

export interface FeedbackImageMeta {
	feedbackId: string;
	pos: number;
	mime: string;
}

export interface FeedbackImageRecord {
	mime: string;
	// base64, so it fits the text-only SqlDriver params
	data: string;
}

export interface FeedbackStore {
	migrate(): Promise<void>;
	insert(rec: Omit<FeedbackRecord, 'reply'>): Promise<void>;
	insertImages(feedbackId: string, images: readonly FeedbackImageRecord[]): Promise<void>; // position is the array index
	imageMeta(ids: readonly string[]): Promise<FeedbackImageMeta[]>; // no bytes, ordered by position
	image(feedbackId: string, pos: number): Promise<FeedbackImageRecord | null>;
	list(limit: number): Promise<FeedbackRecord[]>; // newest first
	get(id: string): Promise<FeedbackRecord | null>;
	setStatus(id: string, status: FeedbackStatus): Promise<void>;
	setReply(id: string, text: string, at: number): Promise<void>; // a new reply is unseen again
	markReplySeen(id: string, at: number): Promise<void>;
	repliesFor(userId: string): Promise<FeedbackRecord[]>; // newest reply first
	remove(id: string): Promise<void>;
}

export interface ReleaseRecord {
	version: number;
	title: string;
	body: string;
	createdAt: number;
}

export interface ReleaseSeenRow {
	userId: string;
	// the users.email column holds the skylight username
	username: string;
	userCreatedAt: number;
	// null when the user has never dismissed a release
	seen: number | null;
}

export interface ReleaseStore {
	migrate(): Promise<void>;
	latest(): Promise<ReleaseRecord | null>;
	list(): Promise<ReleaseRecord[]>; // newest first
	insert(rec: ReleaseRecord): Promise<void>;
	remove(version: number): Promise<void>;
	seenVersion(userId: string): Promise<number | null>;
	setSeen(userId: string, version: number): Promise<void>; // never lowers it
	seenRows(): Promise<ReleaseSeenRow[]>;
}
