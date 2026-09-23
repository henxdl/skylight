// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { dropSeen } from '../changes/dedupe.js';
import { diffSnapshots, type ChangeSet } from '../changes/diff.js';
import { CookieJar } from '../skyward/http/cookie-jar.js';
import { HttpClient } from '../skyward/http/client.js';
import { DEFAULT_DISTRICT } from '../skyward/districts/plano.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { SkywardError } from '../skyward/errors.js';
import { buildSnapshot } from '../snapshot/build.js';
import type { Snapshot, SyncProgress } from '../snapshot/types.js';
import { AuthError, type AccountService } from './service.js';
import type { Vault } from './vault.js';

export interface SyncResult {
	snapshot: Snapshot;
	changes: ChangeSet | null;
}

export async function syncIntoVault(
	vault: Vault,
	onProgress?: (p: SyncProgress) => void,
	district: DistrictConfig = DEFAULT_DISTRICT,
	options: { budget?: number } = {}
): Promise<SyncResult> {
	const creds = await vault.loadCredentials();
	if (!creds) throw new AuthError('skyward-required');
	const prev = await vault.loadSnapshot().catch(() => null);

	const snapshot = await buildSnapshot(
		new HttpClient({ jar: new CookieJar() }),
		district,
		creds,
		onProgress,
		{
			previous: prev,
			...(options.budget === undefined ? {} : { budget: options.budget })
		}
	);
	const found =
		prev && prev.version === snapshot.version && prev.districtId === snapshot.districtId
			? diffSnapshots(prev, snapshot)
			: null;
	// a retried run can rediscover what's already in the feed
	const changes = found && dropSeen(found, (await vault.loadActivity().catch(() => []))[0]);

	await vault.saveSnapshot(snapshot);
	if (changes) await vault.appendActivity(changes);
	return { snapshot, changes };
}

export interface BackgroundSummary {
	users: number;
	synced: number;
	changed: number;
	pushed: number;
	failed: number;
}

// each sync is ~25 subrequests and platforms cap those per invocation, hence `limit` and the `only` escape hatch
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
	const all = await accounts.listBackgroundUsers();
	const users = (options.only ? all.filter((u) => options.only!.includes(u.id)) : all).slice(0, options.limit ?? 20);
	const summary: BackgroundSummary = { users: users.length, synced: 0, changed: 0, pushed: 0, failed: 0 };

	for (const user of users) {
		try {
			const vault = await accounts.serverVault(user);
			if (!vault) throw new Error('no server key');
			const { changes } = await (options.sync ?? ((v) => syncIntoVault(v, undefined, options.district, options.budget === undefined ? {} : { budget: options.budget })))(vault);
			summary.synced++;
			if (changes) {
				summary.changed++;
				summary.pushed += await accounts.pushChanges(user.id, changes).catch(() => 0);
			}
		} catch (err) {
			summary.failed++;
			// event names only, never raw messages, those can carry response text
			const kind = err instanceof SkywardError ? err.kind : 'error';
			await accounts.audit(user.id, `bg-sync-failed:${kind}`).catch(() => {});
			// message is a fixed template with the url redacted, safe to log
			if (err instanceof SkywardError) {
				console.error('bg-sync-failed', kind, `${err.name}: ${err.message}`.slice(0, 300));
			}
		}
	}
	return summary;
}

export async function listBackgroundUserIds(accounts: AccountService, limit = 50): Promise<string[]> {
	return (await accounts.listBackgroundUsers()).slice(0, limit).map((u) => u.id);
}
