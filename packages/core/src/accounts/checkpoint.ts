// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { openJson, sealJson } from '../crypto/envelope.js';
import { deriveSecretKey } from '../crypto/kdf.js';
import { resumeCookies } from '../skyward/auth/classlink-adfs.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import type { HttpClient } from '../skyward/http/client.js';
import type { Cookie } from '../skyward/http/cookie-jar.js';
import {
	CLASSLINK_TTL_MS,
	SESSION_SOFT_TTL_MS,
	isSessionLost,
	type AuthStart,
	type SkywardCredentials,
	type SkywardSession
} from '../skyward/session.js';
import { buildSnapshot, type BuildOptions } from '../snapshot/build.js';
import type { Snapshot, SyncProgress } from '../snapshot/types.js';

// where the next sync resumes sign-in from, so a run seconds or minutes later skips most of the ~17-request login

export interface Checkpoint {
	skyward: SkywardSession | null;
	// skyward's idle timer restarts with every request, so this is the last use, not when it was issued
	usedAt: number;
	classlink: { cookies: Cookie[]; at: number } | null;
}

// a signed-in user's id, or a guest's skyward login (hashed before it goes into the aad)
export type CheckpointOwner = { user: string } | { guest: SkywardCredentials };

export interface CheckpointBuild extends Omit<BuildOptions, 'auth' | 'onSession'> {
	checkpoint?: Checkpoint | null;
}

export interface CheckpointResult {
	snapshot: Snapshot;
	checkpoint: Checkpoint | null;
}

const hasClsession = (cookies: readonly Cookie[]): boolean =>
	cookies.some((c) => c.name === 'clsession');

// skips a half that has certainly idled out instead of spending a request to find that out
export function resumeFrom(
	cp: Checkpoint | null | undefined,
	credentials: SkywardCredentials,
	district: DistrictConfig,
	now: number
): AuthStart {
	const cl =
		cp?.classlink && hasClsession(cp.classlink.cookies) && now - cp.classlink.at <= CLASSLINK_TTL_MS
			? cp.classlink.cookies
			: null;
	if (
		cp?.skyward &&
		cp.skyward.districtId === district.id &&
		now - cp.usedAt <= SESSION_SOFT_TTL_MS
	) {
		return { from: 'skyward', session: cp.skyward, ...(cl ? { classlink: cl } : {}), credentials };
	}
	return cl
		? { from: 'classlink', cookies: cl, credentials }
		: { from: 'credentials', credentials };
}

// a freshly minted skyward session means classlink was just used too, so its clock restarts
export function captureCheckpoint(
	http: HttpClient,
	district: DistrictConfig,
	session: SkywardSession,
	minted: boolean,
	prev: Checkpoint | null | undefined,
	now: number
): Checkpoint {
	const { skyward, classlink } = resumeCookies(http.jar.toJSON(), district);
	const live = skyward.some((c) => c.name === district.skyward.sessionCookieName);
	return {
		skyward: live
			? { districtId: district.id, cookies: skyward, establishedAt: session.establishedAt }
			: null,
		usedAt: now,
		classlink:
			minted && hasClsession(classlink)
				? { cookies: classlink, at: now }
				: (prev?.classlink ?? null)
	};
}

// a student signing into skyward mid-sync kills our session; that gets one more try from the next checkpoint
// down, on the same client so the retry still counts against the run's request budget
export async function buildFromCheckpoint(
	http: HttpClient,
	district: DistrictConfig,
	credentials: SkywardCredentials,
	onProgress: ((p: SyncProgress) => void) | undefined,
	options: CheckpointBuild = {}
): Promise<CheckpointResult> {
	const { checkpoint: cp, ...rest } = options;
	const now = options.now ?? Date.now;
	let start = resumeFrom(cp, credentials, district, now());
	for (let attempt = 0; ; attempt++) {
		// assigned from the onSession callback, which narrowing can't see
		let session = null as SkywardSession | null;
		const from = start;
		try {
			const snapshot = await buildSnapshot(http, district, credentials, onProgress, {
				...rest,
				auth: from,
				onSession: (s) => (session = s)
			});
			if (!session) return { snapshot, checkpoint: null };
			const minted = !(from.from === 'skyward' && session === from.session);
			return {
				snapshot,
				checkpoint: captureCheckpoint(http, district, session, minted, cp, now())
			};
		} catch (e) {
			// sign-in itself already walked every checkpoint, only a session lost after it gets a retry
			if (attempt > 0 || !session || !isSessionLost(e)) throw e;
			const cl = resumeCookies(http.jar.toJSON(), district).classlink;
			start = hasClsession(cl)
				? { from: 'classlink', cookies: cl, credentials }
				: resumeFrom(cp && { ...cp, skyward: null }, credentials, district, now());
		}
	}
}

// lives as long as the longer-lived half could; nothing in it works after that
const SEAL_TTL_MS = CLASSLINK_TTL_MS;

const aadOf = (owner: string): string => `checkpoint:${owner}`;

// for client-driven syncs: the browser carries it between runs but can't read it, and the aad pins it to one owner
export async function sealCheckpoint(
	secret: string,
	cp: Checkpoint,
	owner: string,
	now: number
): Promise<string> {
	return sealJson(
		await deriveSecretKey(secret, 'checkpoint'),
		{ ...cp, exp: now + SEAL_TTL_MS },
		aadOf(owner)
	);
}

export async function openCheckpoint(
	secret: string,
	sealed: unknown,
	owner: string,
	now: number
): Promise<Checkpoint | null> {
	if (typeof sealed !== 'string' || !sealed) return null;
	try {
		const { exp, ...cp } = await openJson<Checkpoint & { exp: number }>(
			await deriveSecretKey(secret, 'checkpoint'),
			sealed,
			aadOf(owner)
		);
		return typeof exp === 'number' && exp > now ? cp : null;
	} catch {
		/* forged, another owner's, or sealed under an old secret: sign in from the next checkpoint down */
		return null;
	}
}
