// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { AccountStore, BlobKind } from '@skylight/ports';
import { openJson, sealJson } from '../crypto/envelope.js';
import type { ChangeSet } from '../changes/diff.js';
import type { SkywardCredentials } from '../skyward/session.js';
import type { Checkpoint } from './checkpoint.js';
import type { WhatIfState } from '../grades/whatif-state.js';
import { readAddedCourses, type AddedCourse } from '../grades/added.js';
import type { Snapshot } from '../snapshot/types.js';

// each blob is bound to owner+kind via the aes-gcm aad, so rows can't get swapped between users even with db access

// a sync that finds changes adds one set (a few KB), so 500 keeps roughly a school year and the sealed blob well under a megabyte
export const MAX_ACTIVITY = 500;

export class Vault {
	constructor(
		private readonly store: AccountStore,
		readonly userId: string,
		private readonly dek: Uint8Array<ArrayBuffer>,
		private readonly now: () => number
	) {}

	private aad(kind: BlobKind) {
		return `${kind}:${this.userId}`;
	}

	private async get<T>(kind: BlobKind): Promise<T | null> {
		const row = await this.store.getBlob(this.userId, kind);
		return row ? openJson<T>(this.dek, row.ciphertext, this.aad(kind)) : null;
	}

	private async put(kind: BlobKind, val: unknown): Promise<void> {
		await this.store.putBlob(this.userId, kind, await sealJson(this.dek, val, this.aad(kind)), this.now());
	}

	sealFor = (kind: BlobKind, val: unknown) => sealJson(this.dek, val, this.aad(kind));

	loadCredentials = () => this.get<SkywardCredentials>('credential');
	saveCredentials = (c: SkywardCredentials) => this.put('credential', c);
	loadSnapshot = () => this.get<Snapshot>('snapshot');
	saveSnapshot = (s: Snapshot) => this.put('snapshot', s);
	loadCheckpoint = () => this.get<Checkpoint>('checkpoint');
	saveCheckpoint = (cp: Checkpoint) => this.put('checkpoint', cp);
	dropCheckpoint = () => this.store.deleteBlob(this.userId, 'checkpoint');

	// a password reset swaps the key, the old blob can't open and counts as empty
	async loadWhatIf(): Promise<WhatIfState | null> {
		return this.get<WhatIfState>('whatif').catch(() => null);
	}

	saveWhatIf = (s: WhatIfState) => this.put('whatif', s);
	dropWhatIf = () => this.store.deleteBlob(this.userId, 'whatif');

	async loadAdded(): Promise<AddedCourse[]> {
		return readAddedCourses(await this.get<unknown>('added').catch(() => null));
	}

	saveAdded = (list: readonly AddedCourse[]) => this.put('added', list);
	dropAdded = () => this.store.deleteBlob(this.userId, 'added');

	async loadActivity(): Promise<ChangeSet[]> {
		return (await this.get<ChangeSet[]>('activity')) ?? [];
	}

	async appendActivity(set: ChangeSet): Promise<void> {
		await this.put('activity', [set, ...(await this.loadActivity())].slice(0, MAX_ACTIVITY));
	}
}
