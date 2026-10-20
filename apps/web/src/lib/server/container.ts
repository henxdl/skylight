// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import { D1Driver, type D1DatabaseLike } from '@skylight/adapter-cloudflare';
import { MemoryRateLimiter, NodeSqliteDriver } from '@skylight/adapter-node';
import { SqlAccountStore, SqlAnalyticsStore, SqlFeedbackStore, SqlRateLimiter, SqlReleaseStore } from '@skylight/adapter-sql';
import { AccountService, Analytics, Feedback, generateVapidKeys, Releases, type VapidConfig } from '@skylight/core';
import type { RateLimiter, SqlDriver } from '@skylight/ports';
import type * as NodeFs from 'node:fs';
import { cachedStore } from './read-cache';

// only file that knows which platform is underneath; new host = new branch here + adapter package
export interface AiLike {
	run(model: string, input: unknown): Promise<{ response?: string }>;
}

export interface Services {
	accounts: AccountService;
	analytics: Analytics;
	feedback: Feedback;
	releases: Releases;
	isAdmin(username: string): boolean; // set via ADMIN_USERNAMES
	limiter: RateLimiter;
	localLimiter: RateLimiter; // isolate-memory only, for high-volume low-stakes limits
	cronSecret: string | null;
	subrequestBudget: number | undefined; // unset = core default (46), bump SUBREQUEST_BUDGET on a bigger plan
	ai: AiLike | undefined;
	sessionCookie: { name: string; secure: boolean };
}

interface PlatformEnv {
	DB?: D1DatabaseLike;
	AI?: AiLike;
	[key: string]: unknown;
}

let cached: Services | null = null;

// share only the finished value, a pending one dies with its request
export async function getServices(platform: { env?: PlatformEnv } | undefined): Promise<Services> {
	if (cached) return cached;
	const s = await build(platform?.env ?? {});
	return (cached ??= s);
}

async function build(pe: PlatformEnv): Promise<Services> {
	const secret = (name: string): string | undefined => {
		const v = pe[name] ?? env[name];
		return typeof v === 'string' && v ? v : undefined;
	};

	let db: SqlDriver;
	let limiter: RateLimiter;
	let sessionSecret = secret('SESSION_SECRET');
	let masterKek = secret('MASTER_KEK') ?? null;
	let vapid: VapidConfig | null = null;
	const vapidPublic = secret('VAPID_PUBLIC_KEY');
	const vapidPrivate = secret('VAPID_PRIVATE_KEY');
	if (vapidPublic && vapidPrivate) {
		vapid = {
			publicKey: vapidPublic,
			privateKey: vapidPrivate,
			subject: secret('VAPID_SUBJECT') ?? 'mailto:admin@localhost.invalid'
		};
	}

	if (dev) {
		// dev always uses sqlite + generated secrets even if the emulator also has a D1 binding
		const fs = process.getBuiltinModule('node:fs');
		fs.mkdirSync('.data', { recursive: true });
		db = new NodeSqliteDriver('.data/skylight.db');
		limiter = new MemoryRateLimiter();
		sessionSecret ??= devSecret(fs, 'session');
		masterKek ??= devSecret(fs, 'master');
		if (!vapid) {
			const k = devVapid(fs) ?? (await newDevVapid(fs));
			vapid = { ...k, subject: 'mailto:dev@localhost.invalid' };
		}
	} else if (pe.DB) {
		db = new D1Driver(pe.DB);
		limiter = new SqlRateLimiter(db);
	} else {
		throw new Error('No database configured: bind a D1 database as `DB`.');
	}

	if (!sessionSecret) throw new Error('SESSION_SECRET is not set.');
	const sqlStore = new SqlAccountStore(db);
	// dev reads a local file, nothing worth caching
	const store = dev ? sqlStore : cachedStore(sqlStore);
	const analyticsStore = new SqlAnalyticsStore(db);
	await sqlStore.migrate();
	if (limiter instanceof SqlRateLimiter) await limiter.migrate();
	await analyticsStore.migrate();
	// after the accounts migrate: feedback.user_id references users
	const feedbackStore = new SqlFeedbackStore(db);
	await feedbackStore.migrate();
	// release_seen references users too
	const releaseStore = new SqlReleaseStore(db);
	await releaseStore.migrate();
	const admins = new Set(
		(secret('ADMIN_USERNAMES') ?? '')
			.split(',')
			.map((u) => u.trim().toLowerCase())
			.filter(Boolean)
	);

	return {
		accounts: new AccountService(store, {
			sessionSecret,
			masterKek,
			vapid,
			...(secret('IDENTITY_SECRET') ? { identitySecret: secret('IDENTITY_SECRET')! } : {})
		}),
		analytics: new Analytics(analyticsStore, Date.now, async () => [
			...(await sqlStore.listUsersByTier(1)),
			...(await sqlStore.listUsersByTier(2))
		].map((u) => u.skywardHash)),
		feedback: new Feedback(feedbackStore, { usernameOf: async (id) => (await sqlStore.getUser(id))?.email ?? null, guestSecret: sessionSecret }),
		releases: new Releases(releaseStore),
		isAdmin: (username) => dev || admins.has(username.toLowerCase()), // dev: everyone's an admin, no setup needed
		limiter,
		localLimiter: new MemoryRateLimiter(),
		cronSecret: secret('CRON_SECRET') ?? null,
		subrequestBudget: budgetFrom(secret('SUBREQUEST_BUDGET')),
		ai: dev && !secret('SKYLIGHT_DEV_AI') ? undefined : pe.AI, // dev would hit cloudflare's real service and could bill
		// __Host- needs Secure, which plain http localhost can't always do
		sessionCookie: dev ? { name: 'skylight_session', secure: false } : { name: '__Host-skylight', secure: true }
	};
}

function budgetFrom(raw: string | undefined): number | undefined {
	const n = Number(raw);
	return Number.isInteger(n) && n >= 30 ? n : undefined;
}

function readDevSecrets(fs: typeof NodeFs): Record<string, unknown> {
	try {
		return JSON.parse(fs.readFileSync('.data/dev-secrets.json', 'utf8')) as Record<string, unknown>;
	} catch {
		return {};
	}
}

function devVapid(fs: typeof NodeFs): { publicKey: string; privateKey: string } | null {
	const v = readDevSecrets(fs).vapid as { publicKey?: string; privateKey?: string } | undefined;
	return v?.publicKey && v.privateKey ? { publicKey: v.publicKey, privateKey: v.privateKey } : null;
}

async function newDevVapid(fs: typeof NodeFs) {
	const keys = await generateVapidKeys();
	fs.writeFileSync('.data/dev-secrets.json', JSON.stringify({ ...readDevSecrets(fs), vapid: keys }));
	return keys;
}

function devSecret(fs: typeof NodeFs, name: string): string {
	const file = '.data/dev-secrets.json';
	let all: Record<string, string> = {};
	try {
		all = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
	} catch {
		// missing or unreadable file means no saved secrets yet
	}
	if (!all[name]) {
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		all[name] = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
		fs.writeFileSync(file, JSON.stringify(all));
	}
	return all[name]!;
}
