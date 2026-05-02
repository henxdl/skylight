import type { AccountStore, BlobKind } from '@skylight/ports';
import { openJson, sealJson } from '../crypto/envelope.js';
import type { SkywardCredentials } from '../skyward/session.js';

// each blob is bound to owner+kind via the aes-gcm aad, so rows can't get swapped between users even with db access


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


	loadCredentials = () => this.get<SkywardCredentials>('credential');
	saveCredentials = (c: SkywardCredentials) => this.put('credential', c);


}
