// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { AccountStore, KeyRecord, PushSubscriptionRecord, Tier, UserRecord } from '@skylight/ports';
import { EmailTakenError, SkywardTakenError } from '@skylight/ports';
import { fromB64Url, randomBytes, timingSafeEqual, toB64Url, utf8 } from '../crypto/bytes.js';
import { generateDek, openJson, sealJson, unwrapDek, wrapDek } from '../crypto/envelope.js';
import { PBKDF2_ITERATIONS, deriveAccountKeys, deriveSecretKey } from '../crypto/kdf.js';
import { openCookie, sealCookie } from '../crypto/sealed-cookie.js';
import type { ChangeSet } from '../changes/diff.js';
import { summarize } from '../changes/describe.js';
import { notifyFilter, readNotifyPrefs } from '../changes/notify.js';
import { deviceLabel, pushDeviceId, pushDeviceList, sendWebPush, type PushDevice, type VapidConfig } from '../push/index.js';
import type { SkywardCredentials } from '../skyward/session.js';
import { AUTH_COST } from '../snapshot/build.js';
import type { SyncProgress } from '../snapshot/types.js';
import { openCheckpoint, sealCheckpoint, type Checkpoint, type CheckpointOwner } from './checkpoint.js';
import { AuthError } from './errors.js';
import { createSkywardVerifier, type VerifySkyward } from './skyward-verify.js';
import { hasSkywardDomain } from './login-name.js';
import { Vault } from './vault.js';

export { AuthError, type AuthErrorCode } from './errors.js';

export interface AccountConfig {
	sessionSecret: string;
	// wraps tier-2 keys, null disables them, rotate by rewrapping wrapSrv
	masterKek?: string | null;
	// defaults to sessionSecret, rotating breaks lookup for existing users
	identitySecret?: string;
	vapid?: VapidConfig | null;
	verifySkyward?: VerifySkyward;
	iterations?: number;
	sessionTtlSeconds?: number;
	now?: () => number;
	fetch?: typeof fetch;
}

export interface SessionContext {
	user: UserRecord;
	sessionId: string;
	expiresAt: number;
	kek: Uint8Array<ArrayBuffer>;
}

export interface SignupInput {
	username: string;
	password: string;
	tier: Tier;
	skyward: SkywardCredentials;
}

export interface Issued {
	cookie: string;
	maxAge: number;
	user: UserRecord;
}

// allows @ and . so an email address from an older account still works as a username
const USERNAME = /^[a-z0-9][a-z0-9._@-]{2,63}$/;
const DEFAULT_TTL = 30 * 24 * 3600;
// a session gets a fresh ttl once it's this old, so renewing costs one db write a day, not one per request
const RENEW_AFTER = 24 * 3600;
const BACKGROUND_TIER: Tier = 2;
// time to fix a taken username, short so a changed skyward password soon stops counting
const PROOF_TTL_MS = 600_000;
const MAX_PUSH = 10;

export interface Handoff {
	id: string;
	key: string;
	exp: number;
}

export type HandoffState = 'waiting' | 'used' | 'expired';

const HANDOFF_TTL_MS = 120_000;

export interface Deleted {
	restore: string;
	until: number;
}

const RESTORE_MS = 300_000;
const PURGE_BATCH = 20;

export interface PushTestResult {
	tried: number;
	delivered: number;
	// subscriptions the push service said were gone, deleted
	removed: number;
	// http status of each failed send, 0 when the request never got an answer
	rejected: number[];
}

export class AccountService {
	readonly #store: AccountStore;
	readonly #verifySkyward: VerifySkyward;
	readonly #cfg: Required<Pick<AccountConfig, 'iterations' | 'sessionTtlSeconds' | 'now'>> &
		Pick<AccountConfig, 'sessionSecret' | 'masterKek' | 'identitySecret' | 'vapid' | 'fetch'>;

	constructor(store: AccountStore, config: AccountConfig) {
		if (config.sessionSecret.length < 32) throw new Error('sessionSecret must be at least 32 characters.');
		this.#store = store;
		const verify = config.verifySkyward ?? createSkywardVerifier();
		this.#verifySkyward = (c, onRequest) => {
			skywardId(c.username);
			return verify(c, onRequest);
		};
		this.#cfg = {
			sessionSecret: config.sessionSecret,
			masterKek: config.masterKek ?? null,
			identitySecret: config.identitySecret ?? config.sessionSecret,
			vapid: config.vapid ?? null,
			iterations: config.iterations ?? PBKDF2_ITERATIONS,
			sessionTtlSeconds: config.sessionTtlSeconds ?? DEFAULT_TTL,
			now: config.now ?? Date.now,
			...(config.fetch ? { fetch: config.fetch } : {})
		};
	}

	get backgroundSyncAvailable(): boolean {
		return !!this.#cfg.masterKek;
	}

	get pushPublicKey(): string | null {
		return this.#cfg.vapid?.publicKey ?? null;
	}

	// verified only when a skyward proof already vouched for this login
	async signup(
		input: SignupInput,
		opts: { verified?: boolean; storeCredential?: boolean } = {}
	): Promise<Issued> {
		const keep = opts.storeCredential !== false;
		// `email` field on the store actually holds the skylight username, column predates usernames
		const email = this.#precheck(input, keep);

		if (!opts.verified) await this.#verifySkyward(input.skyward);
		const skywardHash = await this.#skywardHash(input.skyward.username);
		if (await this.#store.findUserBySkywardHash(skywardHash)) throw new AuthError('skyward-taken');
		await this.#purgeHolders(email, skywardHash);

		const id = toB64Url(randomBytes(16));
		const salt = randomBytes(16);
		const { verifier, kek } = await deriveAccountKeys(input.password, salt, this.#cfg.iterations);

		const dek = generateDek();
		const keys = await this.#wrapKeys(id, dek, kek, input.tier === 2);

		const user: UserRecord = {
			id,
			email,
			skywardHash,
			salt: toB64Url(salt),
			verifier: toB64Url(verifier),
			iterations: this.#cfg.iterations,
			tier: input.tier,
			createdAt: this.#cfg.now()
		};
		try {
			await this.#store.createUser(user, keys);
		} catch (e) {
			if (e instanceof EmailTakenError) throw new AuthError('username-taken');
			if (e instanceof SkywardTakenError) throw new AuthError('skyward-taken');
			throw e;
		}
		if (keep) await new Vault(this.#store, id, dek, this.#cfg.now).saveCredentials(input.skyward);
		await this.#store.audit(id, 'signup', this.#cfg.now());
		if (!keep) await this.#store.audit(id, 'local-login-on', this.#cfg.now());
		return this.#issue(user, kek);
	}

	async proveSkyward(input: SignupInput, onProgress?: (p: SyncProgress) => void): Promise<string> {
		this.#precheck(input, true);
		const total = AUTH_COST.credentials;
		let n = 0;
		const emit = () => onProgress?.({ stage: 'auth', done: n, total: Math.max(n, total), planned: false, left: Math.max(0, total - n) });
		emit();
		await this.#verifySkyward(input.skyward, () => {
			n++;
			emit();
		});
		if (await this.#store.findUserBySkywardHash(await this.#skywardHash(input.skyward.username))) throw new AuthError('skyward-taken');
		return sealJson(await deriveSecretKey(this.#cfg.sessionSecret, 'skyward-proof'), { exp: this.#cfg.now() + PROOF_TTL_MS }, await this.#proofAad(input.skyward));
	}

	async checkProof(proof: unknown, skyward: SkywardCredentials): Promise<boolean> {
		if (typeof proof !== 'string' || !proof || !skyward?.username || !skyward.password) return false;
		try {
			const { exp } = await openJson<{ exp: number }>(await deriveSecretKey(this.#cfg.sessionSecret, 'skyward-proof'), proof, await this.#proofAad(skyward));
			return typeof exp === 'number' && exp > this.#cfg.now();
		} catch {
			/* forged, sealed under an old secret, or another login's */
			return false;
		}
	}

	async login(input: { username: string; password: string }): Promise<Issued> {
		const user = await this.#store.findUserByEmail(normalizeUsername(input.username) ?? '');
		// unknown usernames still pay for a key derivation so timing can't reveal who has an account
		const salt = user ? fromB64Url(user.salt) : randomBytes(16);
		const { verifier, kek } = await deriveAccountKeys(input.password, salt, user?.iterations ?? this.#cfg.iterations);
		if (!user || !timingSafeEqual(verifier, fromB64Url(user.verifier))) {
			await this.#store.audit(user?.id ?? null, 'login-failed', this.#cfg.now());
			throw new AuthError('invalid-credentials');
		}
		await this.#store.audit(user.id, 'login', this.#cfg.now());
		return this.#issue(user, kek);
	}

	// tier 1 can't recover the old dek and rebuilds from skyward; tier 2 recovers it via the server-wrapped key
	async resetPassword(input: { skyward: SkywardCredentials; newPassword: string }): Promise<Issued> {
		if (input.newPassword.length < 8 || input.newPassword.length > 256) {
			throw new AuthError('weak-password');
		}
		if (!input.skyward?.username || !input.skyward.password) throw new AuthError('skyward-required');
		await this.#verifySkyward(input.skyward);

		const user = await this.#store.findUserBySkywardHash(await this.#skywardHash(input.skyward.username));
		if (!user) throw new AuthError('no-account');

		const salt = randomBytes(16);
		const next = await deriveAccountKeys(input.newPassword, salt, this.#cfg.iterations);
		let keys: KeyRecord;
		const blobs: { kind: 'credential' | 'snapshot' | 'activity'; ciphertext: string | null }[] = [];

		if (user.tier === 2) {
			const dek = await this.#serverDek(user);
			if (!dek) throw new AuthError('tier-unavailable');
			keys = await this.#wrapKeys(user.id, dek, next.kek, true);
			blobs.push({ kind: 'credential', ciphertext: await new Vault(this.#store, user.id, dek, this.#cfg.now).sealFor('credential', input.skyward) });
		} else {
			const dek = generateDek();
			keys = await this.#wrapKeys(user.id, dek, next.kek, false);
			blobs.push(
				{ kind: 'credential', ciphertext: await new Vault(this.#store, user.id, dek, this.#cfg.now).sealFor('credential', input.skyward) },
				{ kind: 'snapshot', ciphertext: null },
				{ kind: 'activity', ciphertext: null }
			);
		}

		const auth = { salt: toB64Url(salt), verifier: toB64Url(next.verifier), iterations: this.#cfg.iterations };
		await this.#store.resetAccount(user.id, auth, keys, blobs, this.#cfg.now());
		await this.#store.audit(user.id, 'password-reset', this.#cfg.now());
		return this.#issue({ ...user, ...auth }, next.kek);
	}

	async resolve(cookie: string | undefined): Promise<SessionContext | null> {
		if (!cookie) return null;
		const now = this.#cfg.now();
		const p = await openCookie<{ sid: string; uid: string; kek: string }>(this.#cfg.sessionSecret, cookie, now);
		if (!p) return null;
		const session = await this.#store.getSession(p.sid);
		if (!session || session.revoked || session.expiresAt <= now || session.userId !== p.uid) return null;
		const user = await this.#store.getUser(p.uid);
		if (!user) return null;
		return { user, sessionId: session.id, expiresAt: session.expiresAt, kek: fromB64Url(p.kek) };
	}

	// sliding expiry: anyone who opens the app within the ttl stays signed in, idle sessions still lapse;
	// same sid, so revoking it (sign out, password change or reset) still ends it
	async renew(ctx: SessionContext): Promise<{ cookie: string; maxAge: number } | null> {
		const now = this.#cfg.now();
		const ttl = this.#cfg.sessionTtlSeconds;
		// half the ttl caps it for short test/self-host ttls, where a day would mean never
		const age = ttl * 1000 - (ctx.expiresAt - now);
		if (age < Math.min(RENEW_AFTER, ttl / 2) * 1000) return null;
		await this.#store.extendSession(ctx.sessionId, now + ttl * 1000);
		const cookie = await sealCookie(this.#cfg.sessionSecret, { sid: ctx.sessionId, uid: ctx.user.id, kek: toB64Url(ctx.kek) }, ttl, now);
		return { cookie, maxAge: ttl };
	}

	// the key only ever lives in the qr code, the server keeps a ciphertext it can't open on its own
	async createHandoff(ctx: SessionContext): Promise<Handoff> {
		const now = this.#cfg.now();
		const id = toB64Url(randomBytes(16));
		const key = randomBytes(32);
		const idHash = await handoffHash(id);
		const ciphertext = await sealJson(key, { sid: ctx.sessionId, kek: toB64Url(ctx.kek) }, handoffAad(idHash, ctx.user.id));
		const exp = now + HANDOFF_TTL_MS;
		await this.#store.createHandoff({ idHash, userId: ctx.user.id, ciphertext, expiresAt: exp, used: false }, now);
		return { id, key: toB64Url(key), exp };
	}

	// someone else's handoff reads the same as an unknown one
	async handoffState(ctx: SessionContext, id: string): Promise<HandoffState> {
		const h = id ? await this.#store.getHandoff(await handoffHash(id)) : null;
		if (!h || h.userId !== ctx.user.id) return 'expired';
		if (h.used) return 'used';
		return h.expiresAt > this.#cfg.now() ? 'waiting' : 'expired';
	}

	async redeemHandoff(id: string, key: string): Promise<Issued | null> {
		if (!id || !key) return null;
		const now = this.#cfg.now();
		const idHash = await handoffHash(id);
		const h = await this.#store.getHandoff(idHash);
		if (!h || h.used || h.expiresAt <= now) return null;
		let p: { sid: string; kek: string };
		try {
			p = await openJson<{ sid: string; kek: string }>(fromB64Url(key), h.ciphertext, handoffAad(idHash, h.userId));
		} catch {
			return null;
		}
		// signing out on the computer before the phone scans cancels it
		const session = await this.#store.getSession(p.sid);
		if (!session || session.revoked || session.expiresAt <= now || session.userId !== h.userId) return null;
		const user = await this.#store.getUser(h.userId);
		if (!user || !(await this.#store.claimHandoff(idHash, now))) return null;
		await this.#store.audit(user.id, 'handoff', now);
		return this.#issue(user, fromB64Url(p.kek));
	}

	async logout(ctx: SessionContext): Promise<void> {
		await this.#store.revokeSession(ctx.sessionId);
	}

	async changePassword(ctx: SessionContext, oldPassword: string, newPassword: string): Promise<Issued> {
		if (newPassword.length < 8 || newPassword.length > 256) throw new AuthError('weak-password');
		if (await this.localLogin(ctx.user.id)) throw new AuthError('local-login');
		const oldKeys = await this.#verify(ctx.user, oldPassword);

		const salt = randomBytes(16);
		const next = await deriveAccountKeys(newPassword, salt, this.#cfg.iterations);
		const dek = await this.#userDek(ctx.user, oldKeys.kek);
		const wrapped = await wrapDek(next.kek, dek, ctx.user.id, 'user');
		const auth = { salt: toB64Url(salt), verifier: toB64Url(next.verifier), iterations: this.#cfg.iterations };
		await this.#store.updateAuth(ctx.user.id, auth, wrapped);
		await this.#store.revokeUserSessions(ctx.user.id);
		await this.#store.audit(ctx.user.id, 'password-changed', this.#cfg.now());
		return this.#issue({ ...ctx.user, ...auth }, next.kek);
	}

	// nothing is keyed by the username (random kdf salt, aad and wraps use the user id), so sessions stay valid
	async changeUsername(ctx: SessionContext, password: string, username: string): Promise<UserRecord> {
		const { user } = ctx;
		await this.#verify(user, password);
		// `email` field on the store actually holds the skylight username
		const email = normalizeUsername(username);
		if (!email) throw new AuthError('bad-username');
		if (email === user.email) throw new AuthError('username-unchanged');
		if (await this.#store.findUserByEmail(email)) throw new AuthError('username-taken');
		await this.#purgeHolders(email, '');
		try {
			await this.#store.updateUsername(user.id, email);
		} catch (e) {
			if (e instanceof EmailTakenError) throw new AuthError('username-taken');
			throw e;
		}
		await this.#store.audit(user.id, 'username-changed', this.#cfg.now());
		return { ...user, email };
	}

	async setTier(ctx: SessionContext, password: string, tier: Tier): Promise<UserRecord> {
		const { user } = ctx;
		const { kek } = await this.#verify(user, password);
		if (tier === 2 && !this.#cfg.masterKek) throw new AuthError('tier-unavailable');
		if (tier === user.tier) return user;
		if (tier === 2 && (await this.localLogin(user.id))) throw new AuthError('local-login');
		if (tier === 2 && (await this.noStore(user.id))) throw new AuthError('no-store');

		await this.#applyTier(user, kek, tier);
		return { ...user, tier };
	}

	async #applyTier(user: UserRecord, kek: Uint8Array<ArrayBuffer>, tier: Tier): Promise<void> {
		const dek = await this.#userDek(user, kek);
		await this.#store.setTier(user.id, tier, await this.#wrapKeys(user.id, dek, kek, tier === 2));
		if (tier < 2) {
			for (const s of await this.#store.listPushSubscriptions(user.id)) await this.#store.removePushSubscription(user.id, s.endpoint);
			// tier 1 carries its checkpoint in the browser, a stored one would outlive the server key it was meant for
			await this.#store.deleteBlob(user.id, 'checkpoint');
		}
		await this.#store.audit(user.id, `tier-${tier}`, this.#cfg.now());
	}

	// the server key only exists for push, so losing the last device drops it without asking for the password again
	async #dropIfIdle(ctx: SessionContext, had: number): Promise<void> {
		if (ctx.user.tier !== 2 || had === 0 || (await this.pushSubscriptionCount(ctx)) > 0) return;
		await this.#applyTier(ctx.user, ctx.kek, 1);
	}

	// local mode is just the absence of the credential blob, the browser keeps the login
	async localLogin(userId: string): Promise<boolean> {
		return (await this.#store.getBlob(userId, 'credential')) === null;
	}

	async setLocalLogin(ctx: SessionContext, password: string, skyward: SkywardCredentials, on: boolean): Promise<void> {
		const { user } = ctx;
		await this.#verify(user, password);
		if (user.tier !== 1) throw new AuthError('tier-unavailable');
		if (skyward?.password !== password) throw new AuthError('password-mismatch');
		await this.#requireSameStudent(user, skyward);
		if (on) await this.#store.deleteBlob(user.id, 'credential');
		else await (await this.vault(ctx)).saveCredentials(skyward);
		await this.#store.audit(user.id, on ? 'local-login-on' : 'local-login-off', this.#cfg.now());
	}

	// server-only settings key, the settings route never takes it from the client
	async noStore(userId: string): Promise<boolean> {
		return (await this.#store.getSettings(userId)).noStore === true;
	}

	async setNoStore(ctx: SessionContext, password: string, on: boolean): Promise<void> {
		const { user } = ctx;
		await this.#verify(user, password);
		if (on && user.tier !== 1) throw new AuthError('tier-unavailable');
		const next = { ...(await this.#store.getSettings(user.id)) };
		if (on) next.noStore = true;
		else delete next.noStore;
		await this.#store.putSettings(user.id, next);
		if (on) for (const k of ['snapshot', 'activity', 'checkpoint', 'whatif', 'added'] as const) await this.#store.deleteBlob(user.id, k);
		await this.#store.audit(user.id, on ? 'no-store-on' : 'no-store-off', this.#cfg.now());
	}

	async hasUsername(username: string): Promise<boolean> {
		const email = normalizeUsername(username);
		return !!email && !!(await this.#store.findUserByEmail(email));
	}

	knownDevice(username: string): Promise<string> {
		return this.#hmac('known-device', normalizeUsername(username) ?? '');
	}

	async matchesStudent(user: UserRecord, skywardUsername: string): Promise<boolean> {
		return (await this.#skywardHash(skywardUsername)) === user.skywardHash;
	}

	async updateSkyward(ctx: SessionContext, creds: SkywardCredentials): Promise<void> {
		if (await this.localLogin(ctx.user.id)) throw new AuthError('local-login');
		const vault = await this.vault(ctx);
		await this.#requireSameStudent(ctx.user, creds);
		await vault.saveCredentials(creds);
	}

	// the kek is sealed under a key only the user gets back, so the server alone can't restore or read anything
	async deleteAccount(ctx: SessionContext, password: string): Promise<Deleted> {
		const { user } = ctx;
		await this.#verify(user, password);
		const now = this.#cfg.now();
		const key = randomBytes(32);
		const tokenHash = await restoreHash(key);
		const ciphertext = await sealJson(key, { kek: toB64Url(ctx.kek) }, restoreAad(user.id));
		const until = now + RESTORE_MS;
		await this.#store.softDeleteUser(user.id, { userId: user.id, tokenHash, ciphertext, deletedAt: now, expiresAt: until, farewell: false });
		await this.#store.audit(user.id, 'deleted', now);
		return { restore: toB64Url(key), until };
	}

	async restore(token: string): Promise<Issued | null> {
		const key = restoreKey(token);
		if (!key) return null;
		const now = this.#cfg.now();
		const tokenHash = await restoreHash(key);
		const d = await this.#store.getDeletion(tokenHash);
		if (!d) return null;
		if (d.expiresAt <= now) {
			await this.#store.deleteUser(d.userId);
			return null;
		}
		let kek: Uint8Array<ArrayBuffer>;
		try {
			kek = fromB64Url((await openJson<{ kek: string }>(key, d.ciphertext, restoreAad(d.userId))).kek);
		} catch {
			return null;
		}
		if (!(await this.#store.claimRestore(tokenHash, now))) return null;
		const user = await this.#store.getUser(d.userId);
		if (!user) return null;
		await this.#store.audit(user.id, 'restored', now);
		return this.#issue(user, kek);
	}

	async farewell(token: string): Promise<string | null> {
		const key = restoreKey(token);
		return key ? this.#store.claimFarewell(await restoreHash(key), this.#cfg.now()) : null;
	}

	async purgeDeleted(limit = PURGE_BATCH): Promise<number> {
		const ids = await this.#store.expiredDeletions(this.#cfg.now(), limit);
		for (const id of ids) await this.#store.deleteUser(id);
		return ids.length;
	}

	// a soft-deleted account gives up its username and skyward login to whoever signs up next
	async #purgeHolders(email: string, skywardHash: string): Promise<void> {
		for (const id of await this.#store.deletedHolders(email, skywardHash)) await this.#store.deleteUser(id);
	}

	async vault(ctx: SessionContext): Promise<Vault> {
		return new Vault(this.#store, ctx.user.id, await this.#userDek(ctx.user, ctx.kek), this.#cfg.now);
	}

	// tier-2 only; the server key is the only way in when nobody's signed in
	async serverVault(user: UserRecord): Promise<Vault | null> {
		const dek = await this.#serverDek(user);
		return dek ? new Vault(this.#store, user.id, dek, this.#cfg.now) : null;
	}

	async backgroundUser(id: string): Promise<UserRecord | null> {
		const user = await this.#store.getUser(id);
		return user?.tier === BACKGROUND_TIER ? user : null;
	}

	listBackgroundUsersUnsorted = () => this.#store.listUsersByTier(BACKGROUND_TIER);

	async listBackgroundUsers(): Promise<UserRecord[]> {
		const users = await this.listBackgroundUsersUnsorted();
		const age = new Map<string, number>();
		for (const u of users) age.set(u.id, (await this.#store.getBlob(u.id, 'snapshot'))?.updatedAt ?? 0);
		return users.sort((x, y) => age.get(x.id)! - age.get(y.id)!);
	}

	backgroundCounts = () => this.#store.countBackground();
	themeCounts = () => this.#store.countThemes();
	getSettings = (ctx: SessionContext) => this.#store.getSettings(ctx.user.id);
	putSettings = (ctx: SessionContext, s: Record<string, unknown>) => this.#store.putSettings(ctx.user.id, s);
	audit = (userId: string | null, event: string) => this.#store.audit(userId, event, this.#cfg.now());

	async addPush(ctx: SessionContext, sub: { endpoint: string; p256dh: string; auth: string }, ua: string | null = null): Promise<void> {
		if (ctx.user.tier !== 2 || !this.#cfg.vapid) throw new AuthError('tier-unavailable');
		await this.#store.addPushSubscription(ctx.user.id, { ...sub, label: deviceLabel(ua), createdAt: this.#cfg.now() });
		const subs = await this.#store.listPushSubscriptions(ctx.user.id);
		for (const s of subs.slice(0, Math.max(0, subs.length - MAX_PUSH))) await this.#store.removePushSubscription(ctx.user.id, s.endpoint);
	}

	async removePush(ctx: SessionContext, endpoint: string): Promise<void> {
		if (!endpoint) return;
		const had = await this.pushSubscriptionCount(ctx);
		await this.#store.removePushSubscription(ctx.user.id, endpoint);
		await this.#dropIfIdle(ctx, had);
	}

	async listPushDevices(ctx: SessionContext, endpoint: string | null): Promise<PushDevice[]> {
		return pushDeviceList(await this.#store.listPushSubscriptions(ctx.user.id), endpoint);
	}

	// another user's id just isn't in this list, so it reads the same as an unknown one
	async removePushDevice(ctx: SessionContext, id: string): Promise<boolean> {
		const subs = await this.#store.listPushSubscriptions(ctx.user.id);
		for (const s of subs) {
			if ((await pushDeviceId(s.endpoint)) !== id) continue;
			await this.#store.removePushSubscription(ctx.user.id, s.endpoint);
			await this.#dropIfIdle(ctx, subs.length);
			return true;
		}
		return false;
	}

	async pushSubscriptionCount(ctx: SessionContext): Promise<number> {
		return (await this.#store.listPushSubscriptions(ctx.user.id)).length;
	}

	async pushChanges(userId: string, set: ChangeSet): Promise<number> {
		// a sync that started before the account was deleted
		if (!(await this.#store.getUser(userId))) return 0;
		const settings = await this.#store.getSettings(userId);
		const shown = notifyFilter(set, readNotifyPrefs(settings.notify));
		if (!shown) return 0;
		const { title, body } = summarize(shown);
		const url = shown.events.every((e) => e.type === 'message') ? '/app/inbox' : '/app/activity';
		return (await this.#push(userId, { title, body, url, tag: 'skylight-changes', at: this.#cfg.now() })).delivered;
	}

	async pushTest(ctx: SessionContext): Promise<PushTestResult> {
		return this.#push(ctx.user.id, {
			title: 'Skylight notifications are on',
			body: 'You will be told here when a new grade is posted.',
			url: '/app/activity',
			tag: 'skylight-test'
		});
	}

	async #push(userId: string, msg: { title: string; body: string; url: string; tag: string; at?: number }): Promise<PushTestResult> {
		const out: PushTestResult = { tried: 0, delivered: 0, removed: 0, rejected: [] };
		const vapid = this.#cfg.vapid;
		if (!vapid) return out;
		for (const sub of await this.#store.listPushSubscriptions(userId)) {
			out.tried++;
			const r = await sendWebPush(sub as PushSubscriptionRecord, JSON.stringify(msg), vapid, {
				...(this.#cfg.fetch ? { fetch: this.#cfg.fetch } : {}),
				now: this.#cfg.now
			}).catch(() => null);
			if (r?.ok) out.delivered++;
			else if (r?.gone) {
				out.removed++;
				await this.#store.removePushSubscription(userId, sub.endpoint);
			} else out.rejected.push(r?.status ?? 0);
		}
		return out;
	}

	sealCheckpoint = async (owner: CheckpointOwner, cp: Checkpoint): Promise<string> =>
		sealCheckpoint(this.#cfg.sessionSecret, cp, this.#ownerTag(owner), this.#cfg.now());

	openCheckpoint = async (owner: CheckpointOwner, sealed: unknown): Promise<Checkpoint | null> =>
		openCheckpoint(this.#cfg.sessionSecret, sealed, this.#ownerTag(owner), this.#cfg.now());

	#ownerTag = (owner: CheckpointOwner): string => `user:${owner.user}`;

	// HMAC of the lowercased username so the db never stores it directly
	async #skywardHash(username: string): Promise<string> {
		return this.#hmac('skyward-id', skywardId(username), this.#cfg.identitySecret ?? this.#cfg.sessionSecret);
	}

	async #hmac(purpose: string, msg: string, secret: string = this.#cfg.sessionSecret): Promise<string> {
		const key = await crypto.subtle.importKey('raw', await deriveSecretKey(secret, purpose), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
		return toB64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(msg))));
	}

	#precheck(input: SignupInput, keep: boolean): string {
		const email = normalizeUsername(input.username);
		if (!email) throw new AuthError('bad-username');
		if (input.password.length < 8 || input.password.length > 256) throw new AuthError('weak-password');
		if (!input.skyward?.username || !input.skyward.password) throw new AuthError('skyward-required');
		if (input.tier === 2 && !this.#cfg.masterKek) throw new AuthError('tier-unavailable');
		if (!keep && input.tier !== 1) throw new AuthError('tier-unavailable');
		if (!keep && input.skyward.password !== input.password) throw new AuthError('password-mismatch');
		return email;
	}

	// password included, so a proof vouches for exactly the login that passed and nothing else
	async #proofAad(skyward: SkywardCredentials): Promise<string> {
		return `skyward-proof:${await this.#hmac('skyward-proof-owner',`${skywardId(skyward.username)}\n${skyward.password}`)}`;
	}

	async #requireSameStudent(user: UserRecord, creds: SkywardCredentials | undefined): Promise<void> {
		if (!creds?.username || !creds.password) throw new AuthError('skyward-required');
		if ((await this.#skywardHash(creds.username)) !== user.skywardHash) throw new AuthError('skyward-mismatch');
		await this.#verifySkyward(creds);
	}

	async #verify(user: UserRecord, password: string) {
		const keys = await deriveAccountKeys(password, fromB64Url(user.salt), user.iterations);
		if (!timingSafeEqual(keys.verifier, fromB64Url(user.verifier))) throw new AuthError('wrong-password');
		return keys;
	}

	async #userDek(user: UserRecord, kek: Uint8Array<ArrayBuffer>) {
		const keys = await this.#store.getKeys(user.id);
		if (!keys) throw new AuthError('no-vault');
		return unwrapDek(kek, keys.wrapUser, user.id, 'user');
	}

	async #serverDek(user: UserRecord): Promise<Uint8Array<ArrayBuffer> | null> {
		if (user.tier !== 2 || !this.#cfg.masterKek) return null;
		const keys = await this.#store.getKeys(user.id);
		if (!keys?.wrapSrv) return null;
		const srv = await deriveSecretKey(this.#cfg.masterKek, 'srv-wrap', user.id);
		return unwrapDek(srv, keys.wrapSrv, user.id, 'srv');
	}

	async #wrapKeys(userId: string, dek: Uint8Array<ArrayBuffer>, kek: Uint8Array<ArrayBuffer>, server: boolean): Promise<KeyRecord> {
		const wrapSrv =
			server && this.#cfg.masterKek
				? await wrapDek(await deriveSecretKey(this.#cfg.masterKek, 'srv-wrap', userId), dek, userId, 'srv')
				: null;
		return { userId, wrapUser: await wrapDek(kek, dek, userId, 'user'), wrapSrv };
	}

	async #issue(user: UserRecord, kek: Uint8Array<ArrayBuffer>): Promise<Issued> {
		const now = this.#cfg.now();
		const sid = toB64Url(randomBytes(18));
		const ttl = this.#cfg.sessionTtlSeconds;
		await this.#store.createSession({ id: sid, userId: user.id, expiresAt: now + ttl * 1000, revoked: false });
		const cookie = await sealCookie(this.#cfg.sessionSecret, { sid, uid: user.id, kek: toB64Url(kek) }, ttl, now);
		return { cookie, maxAge: ttl, user };
	}
}

async function handoffHash(id: string): Promise<string> {
	return toB64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(id))));
}

const handoffAad = (idHash: string, userId: string): string => `handoff:${idHash}:${userId}`;

async function restoreHash(key: Uint8Array<ArrayBuffer>): Promise<string> {
	return toB64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', key)));
}

const restoreAad = (userId: string): string => `restore:${userId}`;

function restoreKey(token: string): Uint8Array<ArrayBuffer> | null {
	try {
		const key = fromB64Url(token);
		return key.length === 32 ? key : null;
	} catch {
		return null;
	}
}

// the old client cut at the @, so x@mypisd.net would hash apart from x and get a second account
function skywardId(username: string): string {
	if (hasSkywardDomain(username)) throw new AuthError('skyward-domain');
	return username.trim().toLowerCase();
}

function normalizeUsername(raw: string): string | null {
	const e = raw.trim().toLowerCase();
	return USERNAME.test(e) ? e : null;
}
