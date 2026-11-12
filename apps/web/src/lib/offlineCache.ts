// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { fromB64Url, randomBytes, toB64Url, utf8, utf8d } from '@skylight/core';

export type OfflineKind = 'snap' | 'activity';

export interface OfflineCopy {
	uid: string;
	parts: Record<OfflineKind, unknown>;
}

const DB = 'skylight-offline';
const STORE = 'kv';
const VERSION = 'v1';
const KINDS: readonly OfflineKind[] = ['snap', 'activity'];

// bumped by every clear, so a save still encrypting can't write back after sign-out
let gen = 0;

const aad = (uid: string, kind: OfflineKind): string => `offline:${uid}:${kind}`;

function req<T>(r: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
	});
}

function done(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = tx.onabort = () => reject(tx.error);
	});
}

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const r = indexedDB.open(DB, 1);
		r.onupgradeneeded = () => r.result.createObjectStore(STORE);
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
		r.onblocked = () => reject(new Error('blocked'));
	});
}

async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
	const db = await openDb();
	try {
		return await fn(db);
	} finally {
		db.close();
	}
}

async function seal(key: CryptoKey, value: unknown, ad: string): Promise<string> {
	const iv = randomBytes(12);
	const ct = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv, additionalData: utf8.encode(ad) },
			key,
			utf8.encode(JSON.stringify(value))
		)
	);
	return `${VERSION}.${toB64Url(iv)}.${toB64Url(ct)}`;
}

async function open(key: CryptoKey, sealed: string, ad: string): Promise<unknown> {
	const [v, iv, ct] = sealed.split('.');
	if (v !== VERSION || !iv || !ct) throw new Error('Unrecognised ciphertext format.');
	const pt = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: fromB64Url(iv), additionalData: utf8.encode(ad) },
		key,
		fromB64Url(ct)
	);
	return JSON.parse(utf8d.decode(pt));
}

export async function saveOffline(
	uidOf: string | Promise<string>,
	parts: Record<OfflineKind, unknown>
): Promise<void> {
	const mine = gen;
	try {
		const uid = await uidOf;
		await withDb(async (db) => {
			const rtx = db.transaction(STORE, 'readonly');
			const [had, oldKey] = await Promise.all([
				req(rtx.objectStore(STORE).get('uid')),
				req(rtx.objectStore(STORE).get('key'))
			]);
			const same = had === uid && oldKey instanceof CryptoKey;
			// structured clone keeps a non-extractable key non-extractable in idb
			const key = same
				? oldKey
				: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
						'encrypt',
						'decrypt'
					]);
			const sealed = await Promise.all(KINDS.map((k) => seal(key, parts[k], aad(uid, k))));
			if (mine !== gen) return;
			const tx = db.transaction(STORE, 'readwrite');
			const st = tx.objectStore(STORE);
			if (!same) st.clear();
			st.put(key, 'key');
			st.put(uid, 'uid');
			KINDS.forEach((k, i) => st.put(sealed[i], k));
			await done(tx);
		});
	} catch {
		/* private mode, quota or blocked: no offline copy this time */
	}
}

export async function loadOffline(uid?: string): Promise<OfflineCopy | null> {
	try {
		return await withDb(async (db) => {
			const tx = db.transaction(STORE, 'readonly');
			const st = tx.objectStore(STORE);
			const [had, key, ...sealed] = await Promise.all([
				req(st.get('uid')),
				req(st.get('key')),
				...KINDS.map((k) => req(st.get(k)))
			]);
			if (
				typeof had !== 'string' ||
				!(key instanceof CryptoKey) ||
				(uid !== undefined && had !== uid)
			)
				return null;
			const parts = {} as Record<OfflineKind, unknown>;
			for (const [i, k] of KINDS.entries()) {
				const s = sealed[i];
				if (typeof s !== 'string') return null;
				parts[k] = await open(key, s, aad(had, k));
			}
			return { uid: had, parts };
		});
	} catch {
		/* no idb, or a copy that won't decrypt: same as having none */
		return null;
	}
}

export async function clearOffline(): Promise<void> {
	gen++;
	try {
		await withDb(async (db) => {
			const tx = db.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).clear();
			await done(tx);
		});
	} catch {
		/* nothing to clear if idb never opened */
	}
}
