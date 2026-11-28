// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { UserRecord } from '@skylight/ports';
import { newGradeCount } from '../analytics/buckets.js';
import { dropSeen } from '../changes/dedupe.js';
import { diffSnapshots, type ChangeSet } from '../changes/diff.js';
import { CookieJar } from '../skyward/http/cookie-jar.js';
import { HttpClient } from '../skyward/http/client.js';
import { DEFAULT_DISTRICT } from '../skyward/districts/plano.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { SkywardError } from '../skyward/errors.js';
import { isSessionLost, type SkywardCredentials } from '../skyward/session.js';
import { requestTap } from '../snapshot/progress.js';
import type { Snapshot, SyncProgress } from '../snapshot/types.js';
import { buildFromCheckpoint, type Checkpoint, type CheckpointResult } from './checkpoint.js';
import { AuthError, type AccountService } from './service.js';
import type { Vault } from './vault.js';

export interface SyncResult {
	snapshot: Snapshot;
	changes: ChangeSet | null;
	checkpoint?: Checkpoint | null;
}

export interface VaultSyncOptions {
	budget?: number;
	// 'stored' keeps it in the vault (tier 2, shared with the cron run), otherwise the caller carries it
	checkpoint?: Checkpoint | null | 'stored';
	// browser-only login, used instead of the stored credentials
	credentials?: SkywardCredentials;
	// device-only grades: the browser keeps snapshot and activity, the vault holds neither
	store?: false;
	previous?: Snapshot | null;
}

export async function syncIntoVault(
	vault: Vault,
	onProgress?: (p: SyncProgress) => void,
	district: DistrictConfig = DEFAULT_DISTRICT,
	options: VaultSyncOptions = {}
): Promise<SyncResult> {
	const creds = options.credentials ?? (await vault.loadCredentials());
	if (!creds) throw new AuthError('skyward-required');
	const keep = options.store !== false;
	const prev = keep ? await vault.loadSnapshot().catch(() => null) : (options.previous ?? null);
	const given = options.checkpoint;
	const stored = keep && given === 'stored';
	// an unreadable checkpoint only costs a full sign-in
	const cp = stored ? await vault.loadCheckpoint().catch(() => null) : given === 'stored' ? null : (given ?? null);

	let r: CheckpointResult;
	const tap = requestTap();
	try {
		r = await buildFromCheckpoint(new HttpClient({ jar: new CookieJar(), onTrace: tap.fire }), district, creds, onProgress, {
			previous: prev,
			checkpoint: cp,
			tap,
			...(options.budget === undefined ? {} : { budget: options.budget })
		});
	} catch (e) {
		// a dead session would only cost the next run a request to find out again
		if (stored && cp && isSessionLost(e)) await vault.dropCheckpoint().catch(() => {});
		throw e;
	}
	const { snapshot, checkpoint } = r;
	const found =
		prev && prev.version === snapshot.version && prev.districtId === snapshot.districtId
			? diffSnapshots(prev, snapshot)
			: null;
	if (!keep) return { snapshot, changes: found, checkpoint };
	// a retried run can rediscover what's already in the feed
	const changes = found && dropSeen(found, (await vault.loadActivity().catch(() => []))[0]);

	await vault.saveSnapshot(snapshot);
	if (changes) await vault.appendActivity(changes);
	if (stored && checkpoint) await vault.saveCheckpoint(checkpoint).catch(() => {});
	return { snapshot, changes, checkpoint };
}

export interface BackgroundSummary {
	users: number;
	synced: number;
	changed: number;
	pushed: number;
	failed: number;
	// upstream down (transport, rate-limited), not the user's problem and not audited
	upstream?: number;
	// users left unsynced after the breaker tripped
	skipped?: number;
	grades?: number;
	errors?: Record<string, number>;
}

// one slow adfs makes every user wait the full timeout, so stop after a few in a row
const BREAKER_TRIPS = 3;

const isUpstream = (err: unknown): boolean => err instanceof SkywardError && (err.kind === 'transport' || err.kind === 'rate-limited');
const isSsoDown = (err: unknown): boolean => err instanceof SkywardError && err.kind === 'transport' && (err.hop.startsWith('adfs:') || err.hop.startsWith('sts:'));

// a sync is up to ~46 subrequests (sign-in alone ~17, or 1 when the stored session still holds) and platforms
// cap those per invocation, hence `limit` and the `only` escape hatch
export async function runBackgroundSync(
	accounts: AccountService,
	options: {
		limit?: number;
		district?: DistrictConfig;
		budget?: number;
		only?: readonly string[];
		sync?: (vault: Vault) => Promise<SyncResult>;
	} = {}
): Promise<BackgroundSummary> {
	const all = options.only ? await loadOnly(accounts, options.only) : await accounts.listBackgroundUsers();
	const users = all.slice(0, options.limit ?? 20);
	const summary: BackgroundSummary = { users: users.length, synced: 0, changed: 0, pushed: 0, failed: 0 };

	let down = 0;
	for (const [i, user] of users.entries()) {
		if (down >= BREAKER_TRIPS) {
			summary.skipped = users.length - i;
			console.error('bg-sync-aborted', 'sso-down', summary.skipped);
			break;
		}
		try {
			const vault = await accounts.serverVault(user);
			if (!vault) throw new Error('no server key');
			const { changes } = await (options.sync ?? ((v) => syncIntoVault(v, undefined, options.district, { checkpoint: 'stored', ...(options.budget === undefined ? {} : { budget: options.budget }) })))(vault);
			summary.synced++;
			down = 0;
			if (changes) {
				summary.changed++;
				const n = newGradeCount(changes);
				if (n) summary.grades = (summary.grades ?? 0) + n;
				summary.pushed += await accounts.pushChanges(user.id, changes).catch(() => 0);
			}
		} catch (err) {
			down = isSsoDown(err) ? down + 1 : 0;
			if (isUpstream(err)) {
				summary.upstream = (summary.upstream ?? 0) + 1;
				console.error('bg-sync-upstream', (err as SkywardError).detail);
				continue;
			}
			summary.failed++;
			// event names only, never raw messages, those can carry response text
			const kind = err instanceof SkywardError ? err.kind : 'error';
			summary.errors = { ...summary.errors, [kind]: (summary.errors?.[kind] ?? 0) + 1 };
			await accounts.audit(user.id, `bg-sync-failed:${kind}`).catch(() => {});
			// message is a fixed template with the url redacted, safe to log
			if (err instanceof SkywardError) {
				console.error('bg-sync-failed', kind, `${err.name}: ${err.message}`.slice(0, 300));
			}
		}
	}
	return summary;
}

async function loadOnly(accounts: AccountService, only: readonly string[]): Promise<UserRecord[]> {
	const users: UserRecord[] = [];
	for (const id of new Set(only)) {
		const user = await accounts.backgroundUser(id);
		if (user) users.push(user);
	}
	return users;
}

// slot 0 recurs each window, only the first of the hour rolls up
export function rollupDue(slots: readonly number[], of: number, now: number): boolean {
	return slots.includes(0) && Math.floor(now / 60_000) % 60 < of;
}

export async function listBackgroundUserIds(accounts: AccountService, limit = 50): Promise<string[]> {
	return (await accounts.listBackgroundUsers()).slice(0, limit).map((u) => u.id);
}
