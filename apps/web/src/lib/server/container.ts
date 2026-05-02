import { env } from '$env/dynamic/private';
import { dev } from '$app/environment';
import { MemoryRateLimiter, NodeSqliteDriver } from '@skylight/adapter-node';
import { SqlAccountStore } from '@skylight/adapter-sql';
import { AccountService } from '@skylight/core';
import type { RateLimiter, SqlDriver } from '@skylight/ports';
import type * as NodeFs from 'node:fs';

// only file that knows which platform is underneath; new host = new branch here + adapter package
export interface Services {
	accounts: AccountService;
	limiter: RateLimiter;
	sessionCookie: { name: string; secure: boolean };
}

interface PlatformEnv {
	[key: string]: unknown;
}

let cached: Promise<Services> | null = null;

export function getServices(platform: { env?: PlatformEnv } | undefined): Promise<Services> {
	return (cached ??= build(platform?.env ?? {}).catch((e) => {
		cached = null; // don't cache a failed start
		throw e;
	}));
}

async function build(pe: PlatformEnv): Promise<Services> {
	const secret = (name: string): string | undefined => {
		const v = pe[name] ?? env[name];
		return typeof v === 'string' && v ? v : undefined;
	};

	let db: SqlDriver;
	let limiter: RateLimiter;
	let sessionSecret = secret('SESSION_SECRET');
	let masterKek: string | null = null;

	if (dev) {
		// dev always uses sqlite + generated secrets even if the emulator also has a D1 binding
		const fs = process.getBuiltinModule('node:fs');
		fs.mkdirSync('.data', { recursive: true });
		db = new NodeSqliteDriver('.data/skylight.db');
		limiter = new MemoryRateLimiter();
		sessionSecret ??= devSecret(fs, 'session');
	} else {
		throw new Error('No database configured: bind a D1 database as `DB`.');
	}

	if (!sessionSecret) throw new Error('SESSION_SECRET is not set.');
	const store = new SqlAccountStore(db);
	await store.migrate();

	return {
		accounts: new AccountService(store, {
			sessionSecret,
			masterKek,
		}),
		limiter,
		sessionCookie: { name: 'skylight_session', secure: !dev }
	};
}

function devSecret(fs: typeof NodeFs, name: string): string {
	const file = '.data/dev-secrets.json';
	let all: Record<string, string> = {};
	try {
		all = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
	} catch {}
	if (!all[name]) {
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		all[name] = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
		fs.writeFileSync(file, JSON.stringify(all));
	}
	return all[name]!;
}
