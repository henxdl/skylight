// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { classYearOf, DEFAULT_NOTIFY, diffSnapshots, gpaConfigFor, hasWhatIfState, notifyFilter, readNotifyPrefs, readWhatIfState, schoolYearOf, type ChangeSet, type NotifyKind, type NotifyPrefs, type Snapshot, type SnapshotAssignment, type SyncProgress, type WhatIf, type WhatIfState } from '@skylight/core';
import { latestPeriod, prettyCourse, selectablePeriods, type CourseWhatIf, type ExtraCourse, type PeriodOverrides } from './derive';
import { trackFeature } from './analytics';
import { demoActivity, demoSnapshot } from './demo';
import { isDefaultGpa, readDefaultGpa, writeDefaultGpa, type DefaultGpa } from './defaultGpa';
import { isHiddenCourses, readHiddenCourses, writeHiddenCourses } from './hiddenCourses';
import { isPhoneGrade, readPhoneGrade, writePhoneGrade, type PhoneGrade } from './phoneGrade';
import { NO_MEMO, type InstallMemo } from './install';
import { showDesktop } from './notify';
import { SyncTally, readNdjson, runSync, type Credentials } from './sync';
import { dropGuestToken } from './guestToken';
import { clearOffline, loadOffline, saveOffline } from './offlineCache';
import { applyTheme, paintTheme } from './theme';
import { isTheme, type Theme } from './themes';
import { showToast } from './toast.svelte';

// signed in: state lives server-side. guest: sessionStorage, localStorage only if "remember" is on
const K = {
	snap: 'skylight:snapshot',
	user: 'skylight:username',
	remember: 'skylight:remember',
	last: 'skylight:last',
	lastOwner: 'skylight:last-owner', // username hash of whoever the remembered sync belongs to
	activity: 'skylight:activity',
	seen: 'skylight:seen',
	whatsNew: 'skylight:whats-new',
	session: 'skylight:session',
	lastSync: 'skylight:last-sync',
	lastAttempt: 'skylight:last-attempt',
	desktop: 'skylight:desktop',
	tutorial: 'skylight:tutorial',
	incognito: 'skylight:incognito',
	hideAvatar: 'skylight:hide-avatar',
	decoys: 'skylight:decoys',
	demo: 'skylight:demo',
	install: 'skylight:install',
	notify: 'skylight:notify',
	localLogin: 'skylight:local-login',
	acctSnap: 'skylight:acct-snapshot',
	acctActivity: 'skylight:acct-activity',
	popup: 'skylight:popup' // set once this tab session has shown its one unprompted popup
} as const;

const LOCAL_MISSING = 'Your Skyward login lives in this browser. Sign in again or turn the setting off.';
const WI_SAVE_MS = 1200;
const AUTO_CHECK_MS = 5 * 60 * 1000;
const ME_RETRY_MS: readonly number[] = [1500, 3500];
const ME_TIMEOUT_MS = 8000;
const OUTAGE_BASE_MS = 30 * 1000;
const OUTAGE_MAX_MS = 5 * 60 * 1000;
// everyone learns the same reset time, so spread the return
const OUTAGE_SPREAD_MS = 3 * 60 * 1000;
const OUTAGE_WAKE_MS = 60 * 1000;
const PULL_MS = 5 * 60 * 1000;
const AUTO_CHECK_HEARTBEAT_MS = 30 * 1000;
const OFFLINE_RETRY_MS = 60 * 1000;
// same bound as the vault, guests keep it in localStorage so it stays far below the quota
const MAX_ACTIVITY = 500;
const MAX_SYNC_RUNS = 4;
// bump to re-show the tour once more for everyone
const TUTORIAL_VERSION = 1;
const CLOCK_MS = 30 * 1000;

export type PopupKind = 'whatsnew' | 'release' | 'reply' | 'notify' | 'install' | 'sunset';

type Store = 'session' | 'local';
const store = (w: Store) => (w === 'session' ? sessionStorage : localStorage);

function read<T>(where: Store, key: string): T | null {
	try {
		const raw = store(where).getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
}
function getRaw(where: Store, key: string): string | null {
	try {
		return store(where).getItem(key);
	} catch {
		return null;
	}
}
function write(where: Store, key: string, val: unknown): void {
	try {
		store(where).setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
	} catch {
		/* blocked or full; the in-memory copy still works for this page load */
	}
}
function drop(where: Store, ...keys: string[]): void {
	try {
		for (const k of keys) store(where).removeItem(k);
	} catch {
		// storage may be unavailable (private mode); nothing to clear
	}
}

export interface Account {
	username: string;
	tier: 1 | 2;
	localLogin: boolean;
	noStore: boolean;
}

interface DeviceCopy<T> {
	owner: string; // username hash, so a sibling signing in on this browser never loads it
	data: T;
}

interface OfflineSnap {
	at: string;
	account: Account;
	settings: Record<string, unknown> | null;
	snapshot: Snapshot;
	wi: WhatIfState | null;
}

interface TutorialLocalState {
	seen: Record<string, number>; // username hash -> tour version last completed
}

function readTutorialLocal(): TutorialLocalState {
	const parsed = read<Partial<TutorialLocalState>>('local', K.tutorial);
	return { seen: parsed?.seen && typeof parsed.seen === 'object' ? parsed.seen : {} };
}

function writeTutorialLocal(state: TutorialLocalState): void {
	write('local', K.tutorial, state);
}

// not for secrecy, just keeps the raw username out of localStorage
async function hashUsername(username: string): Promise<string> {
	const bytes = new TextEncoder().encode(username.trim().toLowerCase());
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class ApiError extends Error {
	constructor(message: string, readonly status: number, readonly code: string | undefined) {
		super(message);
	}
}

// any reply, even a 5xx, means the server is reachable
const unreachable = (e: unknown): boolean => !(e instanceof ApiError) && (e instanceof TypeError || !navigator.onLine);

const offlineText = (): string =>
	typeof navigator !== 'undefined' && !navigator.onLine
		? "You're offline. Check your connection and try again."
		: "Couldn't reach Skylight. Check your connection and try again.";

// a failed fetch is a bare TypeError ("Failed to fetch"), never shown as is
export function errText(e: unknown, fallback: string): string {
	if (unreachable(e)) return offlineText();
	return e instanceof Error && e.message ? e.message : fallback;
}

async function send(path: string, init: RequestInit): Promise<Response> {
	try {
		return await fetch(path, init);
	} catch (e) {
		if (e instanceof TypeError || !navigator.onLine) throw new TypeError(offlineText());
		throw e;
	}
}

export async function apiCall<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
	const res = await send(path, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		...(body === undefined ? {} : { body: JSON.stringify(body) })
	});
	const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
	if (res.status === 503 && data.code === 'unavailable') app.noteOutage(data as OutageBody);
	if (!res.ok) throw new ApiError(data.error ?? `Request failed (HTTP ${res.status}).`, res.status, data.code);
	app.clearOutage();
	return data;
}

export async function checkSkyward(body: unknown, onProgress: (p: SyncProgress) => void): Promise<string> {
	const res = await send('/app/api/auth/verify', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
		if (res.status === 503 && data.code === 'unavailable') app.noteOutage(data as OutageBody);
		throw new ApiError(data.error ?? `Request failed (HTTP ${res.status}).`, res.status, data.code);
	}
	let proof = '';
	await readNdjson(res, (msg) => {
		if (msg.type === 'progress') onProgress(msg as unknown as SyncProgress);
		else if (msg.type === 'done' && typeof msg.proof === 'string') proof = msg.proof;
		else if (msg.type === 'error') throw new ApiError(String(msg.error), 400, typeof msg.code === 'string' ? msg.code : undefined);
	});
	if (!proof) throw new Error("Couldn't finish checking your Skyward login. Please try again.");
	return proof;
}

export interface Outage {
	reason: string;
	retryAt: number | null;
	line: string;
	notice: string;
}

interface OutageBody {
	ok?: boolean;
	error?: string;
	reason?: string;
	retryAt?: number | null;
	notice?: string;
}

export function backAround(retryAt: number | null): string | null {
	if (retryAt === null || retryAt <= Date.now()) return null;
	return new Date(retryAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

class AppState {
	rawSnapshot = $state<Snapshot | null>(null);
	hidden = $state<string[]>([]);
	snapshot = $derived.by<Snapshot | null>(() => {
		const s = this.rawSnapshot;
		if (!s || !s.courses.some((c) => this.hidden.includes(c.id))) return s;
		return { ...s, courses: s.courses.filter((c) => !this.hidden.includes(c.id)) };
	});
	period = $state<string>('NW1');
	whatIf = $state<Record<string, CourseWhatIf>>({});
	// typed-in nine-weeks and exam percents from the gpa what-if, by course id then period id
	overall = $state<Record<string, PeriodOverrides>>({});
	// made-up classes added in that what-if, their grades live in overall like any other class
	extra = $state<ExtraCourse[]>([]);
	wiOrder = $state<string[]>([]);
	#extraSeq = 0;
	whatIfSave = $state(true);
	#wiTimer: ReturnType<typeof setTimeout> | null = null;
	#wiDirty = false;
	#wiLoaded = false;
	#wiHide = () => {
		if (document.visibilityState === 'hidden') void this.#flushWi();
	};
	ready = $state(false);
	// "try it" mode: a made-up student in memory, no login and no server
	demo = $state(false);
	// true once the quick "who am I" call resolves, before the snapshot pull, so auth pages redirect early
	meChecked = $state(false);
	authFailed = $state(false);
	outage = $state<Outage | null>(null);
	notice = $state('');
	offline = $state(false);
	cachedAt = $state('');
	#offlineTimer: ReturnType<typeof setInterval> | null = null;
	#reconnecting = false;

	account = $state<Account | null>(null);
	features = $state<{ backgroundSync: boolean; pushPublicKey: string | null; ai: boolean; admin?: boolean }>({ backgroundSync: false, pushPublicKey: null, ai: false });
	pushDevices = $state(0);

	activity = $state<ChangeSet[]>([]);
	seenAt = $state('');
	toast = $state<ChangeSet | null>(null); // shown as a banner till dismissed
	// changes since the previous open, captured once so later syncs don't reshuffle the popup
	arrivals = $state<ChangeSet[]>([]);
	whatsNewOpen = $state(false);
	installAsked = $state(false);

	remember = $state(false);
	desktopAlerts = $state(false);
	// blurs grade/gpa figures until hovered, this device only like remember/desktopAlerts
	incognito = $state(false);
	// swaps the skyward profile photo for the initial, also this device only
	hideAvatar = $state(false);
	// incognito shows plausible fake numbers instead of blurred real ones, also this device only
	decoys = $state(true);
	autoCheck = $state(false);
	whatsNew = $state(true);
	defaultGpa = $state<DefaultGpa>('cumulative');
	phoneGrade = $state<PhoneGrade>('nineweeks');
	notify = $state<NotifyPrefs>({ ...DEFAULT_NOTIFY });
	hasCredentials = $state(false);
	syncing = $state(false);
	syncError = $state('');
	lastChecked = $state('');
	// schedules the next auto-check, a failed try still waits the full interval so it can't hammer the rate limit
	lastAttempt = $state('');
	nextCheckAt = $state(''); // '' when auto-check is off, drives the countdown in Settings

	signingIn = $state(false);
	loadText = $state('');
	loadFraction = $state(0);

	// async guest hash lookup means this can't be a plain $derived, see #refreshTutorialOpen
	tutorialOpen = $state(false);
	tourOpen = $state(false); // set by TutorialOverlay while the tour is on screen
	popup = $state<PopupKind | null>(null);
	popupSpent = $state(false);
	clock = $state(Date.now());
	#clockTimer: ReturnType<typeof setInterval> | null = null;
	#wiFailed = false;

	#creds: Credentials | null = null;
	// sealed sign-in checkpoint from the last sync, memory only so it dies with the tab or on sign-out
	#resume: string | null = null;
	#timer: ReturnType<typeof setInterval> | null = null;
	#checkEveryMs = AUTO_CHECK_MS;
	#backgroundHandled = false;
	// consecutive failed checks, each one doubles the wait before the next
	#failures = 0;
	#onVisible = () => {
		if (typeof document !== 'undefined' && document.visibilityState === 'visible' && this.#due()) void this.#runCheck();
	};
	#serverSettings: Record<string, unknown> | null = null;
	#guestUsernameHash: string | null = null;
	// device copy of this guest's last sync while a sync runs, what it diffs against and reuses
	#remembered: Snapshot | null = null;
	#outageTimer: ReturnType<typeof setTimeout> | null = null;
	#outageTries = 0;
	#outageChecked = 0;
	// device-only grades: the server keeps no copy, so this browser holds the account's
	#owner: string | null = null;

	get unseen(): ChangeSet[] {
		return this.activity.filter((c) => c.at > this.seenAt);
	}

	// which gpa rules apply, from skyward's grade level or else how many high school years the history shows
	get classYear(): number | null {
		return classYearOf(this.rawSnapshot?.academicHistory, schoolYearOf(new Date().toISOString().slice(0, 10)), this.rawSnapshot?.gradeLevel);
	}

	get gpaCfg() {
		return gpaConfigFor(this.classYear);
	}

	get unread(): number {
		return this.unseen.length;
	}

	get popupFree(): boolean {
		return this.ready && !this.popup && !this.popupSpent && !this.tourOpen && !this.tutorialOpen;
	}

	// one unprompted popup per tab session, the rest come back next time
	claimPopup(kind: PopupKind): boolean {
		if (this.popup === kind) return true;
		if (!this.popupFree) return false;
		this.popup = kind;
		this.popupSpent = true;
		write('session', K.popup, '1');
		return true;
	}

	releasePopup(kind: PopupKind) {
		if (this.popup === kind) this.popup = null;
	}

	#tickClock = () => {
		if (document.visibilityState !== 'visible') {
			if (this.#clockTimer) clearInterval(this.#clockTimer);
			this.#clockTimer = null;
			return;
		}
		this.clock = Date.now();
		this.#clockTimer ??= setInterval(this.#tickClock, CLOCK_MS);
	};

	installMemo(): InstallMemo {
		return { ...NO_MEMO, ...read<Partial<InstallMemo>>('local', K.install) };
	}

	saveInstallMemo(m: InstallMemo): void {
		write('local', K.install, m);
	}

	get serverMode(): boolean {
		return !!this.account;
	}

	get persistWhatIf(): boolean {
		return this.serverMode && !this.account?.noStore && this.whatIfSave;
	}

	get phoneInstallUntil(): number | null {
		const v = this.#serverSettings?.phoneInstall;
		return this.serverMode && typeof v === 'number' ? v : null;
	}

	async setPhoneInstall(on: boolean): Promise<void> {
		if (!this.serverMode) return;
		if (!on) this.#serverSettings = { ...(this.#serverSettings ?? {}), phoneInstall: null };
		const r = await apiCall<{ settings: Record<string, unknown> }>('POST', '/app/api/account/settings', { phoneInstall: on });
		this.#serverSettings = r.settings;
	}

	get canRefresh(): boolean {
		return !this.offline && (this.serverMode || this.hasCredentials);
	}

	#loading: Promise<void> | null = null;

	load(): Promise<void> {
		return (this.#loading ??= this.#load());
	}

	async #load() {
		this.popupSpent = getRaw('session', K.popup) === '1';
		this.#tickClock();
		document.addEventListener('visibilitychange', this.#tickClock);
		this.remember = getRaw('local', K.remember) === '1';
		this.desktopAlerts =
			getRaw('local', K.desktop) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
		this.incognito = getRaw('local', K.incognito) === '1';
		this.hideAvatar = getRaw('local', K.hideAvatar) === '1';
		// on unless explicitly turned off
		this.decoys = getRaw('local', K.decoys) !== '0';
		this.seenAt = getRaw('local', K.seen) ?? '';
		this.lastChecked = getRaw('local', K.lastSync) ?? '';
		this.lastAttempt = getRaw('local', K.lastAttempt) ?? this.lastChecked;

		const status = this.#fetchStatus();
		const known = await this.#checkMe();
		// a signed-out /auth/me needs no db, it can pass during an outage
		const st = await status;
		if (st) {
			this.notice = st.notice ?? '';
			if (st.ok === false) this.noteOutage(st);
		}
		if (!known || this.ready) return;
		this.meChecked = true;
		this.#applyWhatsNew();
		this.#applyDefaultGpa();
		this.#applyNotify();
		this.#applyWhatIfSave();

		if (this.serverMode) {
			this.#applyAccountTheme();
			// pull() doesn't touch signingIn, so set it here to keep the skeleton up while it runs
			if (!this.offline) {
				this.signingIn = true;
				try {
					if (this.account?.noStore) await this.#loadDevice();
					else await this.pull(false);
				} catch (e) {
					const off = !this.account?.noStore && unreachable(e) && (await this.#goOffline(await hashUsername(this.account!.username)));
					if (!off) this.syncError = errText(e, 'Load failed.');
				} finally {
					this.signingIn = false;
				}
			}
			// nothing synced yet, so read skyward now behind the skeleton; same tick as the finally so it never blinks empty
			if (!this.rawSnapshot && !this.syncError && !this.offline) void this.beginSync();
			// after the kick, otherwise the first check would start a second sync alongside it
			this.#schedule();
		} else {
			if (this.remember) this.activity = read<ChangeSet[]>('local', K.activity) ?? [];
			const s = read<Snapshot>('session', K.snap);
			if (s && s.version === 3) {
				this.rawSnapshot = s;
				this.period = latestPeriod(s);
				if (getRaw('session', K.demo) === '1') {
					this.demo = true;
					this.activity = demoActivity(s);
				}
			}
		}
		await this.#refreshTutorialOpen();
		this.#openSession();
		this.ready = true;
	}

	// a 5xx says nothing about the session, only "no user" signs out
	async #checkMe(): Promise<boolean> {
		let lost = false;
		for (let i = 0; ; i++) {
			try {
				await Promise.race([this.refreshMe(), new Promise((_, no) => setTimeout(() => no(new TypeError('Timed out.')), ME_TIMEOUT_MS))]);
				this.#watchAuth(false);
				return true;
			} catch (e) {
				lost = unreachable(e);
				const wait = ME_RETRY_MS[i];
				if (wait === undefined || (e instanceof ApiError && e.code === 'unavailable') || !navigator.onLine) break;
				await new Promise((go) => setTimeout(go, wait));
			}
		}
		if (this.ready || read<Snapshot>('session', K.snap)?.version === 3) return true;
		if (lost && (await this.#goOffline())) return true;
		this.authFailed = true;
		this.#loading = null;
		this.#watchAuth(true);
		return false;
	}

	#settle() {
		this.#loading ??= Promise.resolve();
		this.authFailed = false;
		this.#watchAuth(false);
		this.meChecked = true;
		this.ready = true;
	}

	// a guest needs nothing from the server, so don't wait on auth
	#finishGuest() {
		if (this.ready) return;
		this.#applyWhatsNew();
		this.#applyDefaultGpa();
		this.#applyNotify();
		this.#applyWhatIfSave();
		this.#settle();
	}

	#authRetry = () => {
		if (this.authFailed && !this.outage && document.visibilityState === 'visible') void this.retryAuth();
	};

	#watchAuth(on: boolean) {
		if (typeof window === 'undefined') return;
		const toggle = on ? 'addEventListener' : 'removeEventListener';
		window[toggle]('online', this.#authRetry);
		document[toggle]('visibilitychange', this.#authRetry);
	}

	async #goOffline(uid?: string): Promise<boolean> {
		const c = await loadOffline(uid);
		const s = c?.parts.snap as Partial<OfflineSnap> | undefined;
		if (!s?.account || s.snapshot?.version !== 3) return false;
		if (!this.account) {
			this.account = s.account;
			this.#serverSettings = s.settings ?? null;
		}
		this.rawSnapshot = s.snapshot;
		this.period = latestPeriod(s.snapshot);
		const a = c?.parts.activity;
		this.activity = Array.isArray(a) ? (a as ChangeSet[]) : [];
		if (s.wi) this.#setWi(readWhatIfState(s.wi, new Set(s.snapshot.courses.map((x) => x.id))));
		this.syncError = '';
		this.#setOffline(true, s.at ?? s.snapshot.fetchedAt);
		return true;
	}

	#setOffline(on: boolean, at = '') {
		this.offline = on;
		this.cachedAt = on ? at : '';
		if (typeof window === 'undefined') return;
		const toggle = on ? 'addEventListener' : 'removeEventListener';
		window[toggle]('online', this.#onReconnect);
		document[toggle]('visibilitychange', this.#onReconnect);
		if (this.#offlineTimer) clearInterval(this.#offlineTimer);
		this.#offlineTimer = on ? setInterval(this.#onReconnect, OFFLINE_RETRY_MS) : null;
	}

	#onReconnect = () => {
		if (this.offline && navigator.onLine && document.visibilityState === 'visible') void this.#reconnect();
	};

	async #reconnect(): Promise<void> {
		if (this.#reconnecting) return;
		this.#reconnecting = true;
		try {
			const was = this.account ? await hashUsername(this.account.username) : null;
			try {
				await this.refreshMe();
			} catch {
				return;
			}
			const at = this.cachedAt;
			this.#setOffline(false);
			if (!this.account) return this.signOut(true);
			if (this.account.noStore || (await hashUsername(this.account.username)) !== was) {
				void clearOffline();
				this.rawSnapshot = null;
				this.activity = [];
				this.#setWi({ whatIf: {}, overall: {}, extra: [], order: [] });
				this.#wiDirty = false;
			}
			this.#applyWhatsNew();
			this.#applyDefaultGpa();
			this.#applyNotify();
			this.#applyWhatIfSave();
			this.#applyAccountTheme();
			try {
				if (this.account.noStore) await this.#loadDevice();
				else await this.pull(false);
			} catch (e) {
				if (this.rawSnapshot && unreachable(e)) return this.#setOffline(true, at);
				this.syncError = errText(e, 'Load failed.');
			}
			if (this.#wiDirty) void this.#flushWi();
			if (!this.rawSnapshot && !this.syncError) void this.beginSync();
			this.#schedule();
			await this.#refreshTutorialOpen();
		} finally {
			this.#reconnecting = false;
		}
	}

	retryAuth(): Promise<void> {
		if (this.outage) return this.#recheck();
		if (this.ready) return Promise.resolve();
		this.authFailed = false;
		return this.load();
	}

	noteOutage(b: OutageBody) {
		this.notice = b.notice ?? '';
		this.outage = { reason: b.reason ?? 'unknown', retryAt: b.retryAt ?? null, line: b.error ?? 'Skylight is having a problem on its end.', notice: this.notice };
		this.#watchOutage(true);
		this.#armOutageRetry();
	}

	clearOutage() {
		const was = this.outage;
		if (!was) return;
		this.outage = null;
		this.#outageTries = 0;
		this.#failures = 0;
		this.#watchOutage(false);
		if (this.#outageTimer) clearTimeout(this.#outageTimer);
		this.#outageTimer = null;
		if (this.syncError === was.line) this.syncError = '';
		if (this.autoCheck && this.ready) void this.#runCheck();
	}

	#outageWake = () => {
		if (this.outage && document.visibilityState === 'visible' && Date.now() - this.#outageChecked >= OUTAGE_WAKE_MS) void this.#recheck();
	};

	#watchOutage(on: boolean) {
		if (typeof window === 'undefined') return;
		const toggle = on ? 'addEventListener' : 'removeEventListener';
		window[toggle]('online', this.#outageWake);
		document[toggle]('visibilitychange', this.#outageWake);
	}

	#armOutageRetry() {
		if (this.#outageTimer || !this.outage || typeof window === 'undefined') return;
		const left = (this.outage.retryAt ?? 0) - Date.now();
		const backoff = Math.min(OUTAGE_BASE_MS * 2 ** this.#outageTries++, OUTAGE_MAX_MS);
		const wait = left > 0 ? left + Math.random() * OUTAGE_SPREAD_MS : backoff * (0.75 + Math.random() / 2);
		this.#outageTimer = setTimeout(() => {
			this.#outageTimer = null;
			if (document.visibilityState === 'visible') void this.#recheck();
		}, wait);
	}

	// status can pass while the hook fails, a failed load retries /auth/me
	async #recheck(): Promise<void> {
		if (this.#outageTimer) clearTimeout(this.#outageTimer);
		this.#outageTimer = null;
		this.#outageChecked = Date.now();
		try {
			if (this.authFailed) {
				this.authFailed = false;
				await this.load();
			} else await this.#checkStatus();
		} finally {
			this.#armOutageRetry();
		}
	}

	async #fetchStatus(): Promise<OutageBody | null> {
		try {
			const res = await fetch('/app/api/status', { signal: AbortSignal.timeout(ME_TIMEOUT_MS) });
			return res.ok ? ((await res.json()) as OutageBody) : null;
		} catch {
			return null;
		}
	}

	async #checkStatus(): Promise<void> {
		const st = await this.#fetchStatus();
		if (!st) return;
		this.notice = st.notice ?? '';
		if (st.ok === false) this.noteOutage(st);
		else if (st.ok === true) this.clearOutage();
	}

	// only a load with data counts as a visit, the previous one is the "since last visit" cutoff
	#openSession() {
		if (!this.serverMode && !this.rawSnapshot) return;
		const prev = Date.parse(getRaw('local', K.session) ?? '');
		write('local', K.session, new Date().toISOString());
		if (!Number.isFinite(prev)) return;
		this.arrivals = this.activity.filter((c) => Date.parse(c.at) > prev);
		this.whatsNewOpen = this.whatsNew && this.arrivals.length > 0;
	}

	closeWhatsNew() {
		this.whatsNewOpen = false;
		this.releasePopup('whatsnew');
	}

	async refreshMe(): Promise<void> {
		const me = await apiCall<{
			user: Account | null;
			features: { backgroundSync: boolean; pushPublicKey: string | null; ai: boolean; admin?: boolean };
			pushDevices: number;
			settings: Record<string, unknown> | null;
		}>('GET', '/app/api/auth/me').catch((e: unknown) => {
			if (e instanceof ApiError && e.status === 401) return null;
			throw e;
		});
		if (!me) {
			this.account = null;
			void clearOffline();
			return;
		}
		// apiCall turns a 200 that isn't json into {}, not a "no user"
		if (me.user === undefined || !me.features) throw new Error('Unexpected reply from /auth/me.');
		this.account = me.user;
		if (me.user && !me.user.localLogin) drop('local', K.localLogin);
		if (me.user && !me.user.noStore) this.#dropDevice();
		if (me.user?.noStore) void clearOffline();
		this.features = me.features;
		this.pushDevices = me.pushDevices;
		// not applied here, would race a settings write still in flight, callers reapply it themselves
		this.#serverSettings = me.settings;
	}

	#applyWhatsNew() {
		this.whatsNew = this.serverMode ? this.#serverSettings?.whatsNew !== false : getRaw('local', K.whatsNew) !== '0';
	}

	#applyDefaultGpa() {
		const fromServer = this.#serverSettings?.defaultGpa;
		this.defaultGpa = this.serverMode && isDefaultGpa(fromServer) ? fromServer : readDefaultGpa();
		const grade = this.#serverSettings?.phoneGrade;
		this.phoneGrade = this.serverMode && isPhoneGrade(grade) ? grade : readPhoneGrade();
		const hid = this.#serverSettings?.hiddenCourses;
		this.hidden = this.serverMode && isHiddenCourses(hid) ? hid : readHiddenCourses();
	}

	#applyWhatIfSave() {
		this.whatIfSave = this.#serverSettings?.whatIfSave !== false;
	}

	#applyNotify() {
		this.notify = readNotifyPrefs(this.serverMode ? this.#serverSettings?.notify : read('local', K.notify));
	}

	async pull(announce = true): Promise<void> {
		const d = await apiCall<{ snapshot: Snapshot | null; activity: ChangeSet[] }>('GET', '/app/api/data').catch((e: unknown) => {
			if (e instanceof ApiError && e.status === 401) void clearOffline();
			throw e;
		});
		const known = this.activity[0]?.at ?? '';
		this.activity = d.activity;
		if (d.snapshot && d.snapshot.version === 3) {
			this.rawSnapshot = d.snapshot;
			this.period = this.rawSnapshot && selectablePeriods(this.rawSnapshot).includes(this.period) ? this.period : latestPeriod(d.snapshot);
		}
		if (this.rawSnapshot && this.persistWhatIf && !this.#wiLoaded) await this.#loadWhatIf();
		const fresh = d.activity[0];
		if (announce && fresh && fresh.at > known) this.announce(fresh);
		this.#saveOffline();
	}

	// guests and device-only accounts never get one, the server holds nothing for them to mirror
	#saveOffline() {
		const acct = this.account;
		if (!acct || acct.noStore || this.offline || this.demo || !this.rawSnapshot) return;
		const snap: OfflineSnap = {
			at: this.rawSnapshot.fetchedAt,
			account: { ...acct },
			settings: $state.snapshot(this.#serverSettings),
			snapshot: $state.snapshot(this.rawSnapshot),
			wi: this.persistWhatIf ? this.#wiState() : null
		};
		void saveOffline(hashUsername(acct.username), { snap, activity: $state.snapshot(this.activity) });
	}

	private announce(set: ChangeSet) {
		const shown = notifyFilter(set, this.notify);
		if (!shown) return;
		this.toast = shown;
		if (this.desktopAlerts && document.hidden) showDesktop(shown);
	}

	apply(next: Snapshot, serverChanges?: ChangeSet | null) {
		if (this.serverMode) {
			if (serverChanges) {
				this.activity = [serverChanges, ...this.activity].slice(0, MAX_ACTIVITY);
				this.announce(serverChanges);
			}
		} else {
			const prev = this.rawSnapshot ?? this.#remembered;
			if (prev && prev.version === 3 && prev.districtId === next.districtId) {
				const set = diffSnapshots(prev, next);
				if (set) {
					this.activity = [set, ...this.activity].slice(0, MAX_ACTIVITY);
					this.announce(set);
				}
			}
			write('session', K.snap, next);
			if (this.remember) this.persistRemembered(next);
		}
		this.rawSnapshot = next;
		if (this.serverMode) this.#saveDevice();
		if (!this.persistWhatIf) this.#setWi({ whatIf: {}, overall: {}, extra: [], order: [] });
		else if (!next.incomplete) this.#pruneWi(next);
		this.period = selectablePeriods(next).includes(this.period) ? this.period : latestPeriod(next);
	}

	private persistRemembered(snapshot: Snapshot | null = this.rawSnapshot) {
		if (snapshot) write('local', K.last, snapshot);
		write('local', K.activity, this.activity);
	}

	async sync(creds?: Credentials, onProgress?: (p: SyncProgress) => void, tally = new SyncTally()): Promise<void> {
		if (this.offline) throw new Error("You're offline. Grades refresh once you're back online.");
		const c = creds ?? this.#creds;
		const useStored = !c && this.serverMode;
		if (!c && !useStored) throw new Error('Sign in again to refresh.');
		const local = useStored ? this.#localCreds() : null;
		if (useStored && this.account?.localLogin && !local) throw new Error(LOCAL_MISSING);
		this.syncing = true;
		this.loadText = tally.text;
		this.loadFraction = tally.fraction;
		const tick = (p: SyncProgress) => {
			tally.update(p);
			this.loadText = tally.text;
			this.loadFraction = tally.fraction;
			onProgress?.(p);
		};
		try {
			const owner = c && !this.serverMode ? await hashUsername(c.username) : null;
			// an unfinished load hasn't read this, the first diff would overwrite it
			if (owner && !this.ready && this.remember) this.activity = read<ChangeSet[]>('local', K.activity) ?? [];
			this.#remembered = owner ? this.#rememberedFor(owner) : null;
			// a sync too big for one request budget comes back flagged incomplete, re-run with
			// what we've got until it's whole or we hit MAX_SYNC_RUNS
			let prev: Snapshot | null = this.rawSnapshot ?? this.#remembered;
			for (let run = 1; run <= MAX_SYNC_RUNS; run++) {
				const r = await runSync(useStored ? { useStored: true, ...(local ?? {}) } : c!, tick, useStored && !this.account?.noStore ? null : prev, this.#resume);
				this.#resume = r.resume;
				this.apply(r.snapshot, r.changes);
				prev = r.snapshot;
				if (!r.snapshot.incomplete || run === MAX_SYNC_RUNS) break;
				tally.next();
				this.loadText = tally.text;
			}
			tally.finish();
			this.loadFraction = tally.fraction;
			if (owner && this.remember) write('local', K.lastOwner, owner);
			this.#saveOffline();
			this.#markChecked();
			this.lastAttempt = this.lastChecked;
			this.#scheduleNext();
			this.syncError = '';
		} catch (e) {
			if (local && e instanceof Error && /username or password/i.test(e.message)) drop('local', K.localLogin);
			void this.#checkStatus();
			throw e;
		} finally {
			this.#remembered = null;
			this.syncing = false;
		}
	}

	// a new tab starts without a snapshot, so a guest's sync would be cold every time and take several
	// runs; the device copy warms it, but only if it's this student's and not a sibling's on the same browser
	#rememberedFor(owner: string): Snapshot | null {
		if (!this.remember || getRaw('local', K.lastOwner) !== owner) return null;
		const s = read<Snapshot>('local', K.last);
		return s && s.version === 3 ? s : null;
	}

	// resolves as soon as skyward accepts the login, rest of the sync runs behind a skeleton
	beginSync(creds?: Credentials, after?: () => void, via?: { tally: SyncTally; onProgress: () => void }): Promise<void> {
		// a retry keeps the old error up until it succeeds, a fresh sign-in starts clean
		if (creds) this.syncError = '';
		return new Promise<void>((resolve, reject) => {
			let verified = false;
			const verify = () => {
				if (verified) return;
				verified = true;
				this.signingIn = true;
				resolve();
			};
			if (!creds) verify();
			this.sync(creds, (p) => {
				via?.onProgress();
				if (p.stage !== 'auth') verify();
			}, via?.tally)
				.then(() => {
					verify();
					after?.();
				})
				.catch((e) => {
					const msg = errText(e, 'Sign-in failed.');
					if (verified) this.syncError = msg;
					else reject(new Error(msg));
				})
				.finally(() => (this.signingIn = false));
		});
	}

	guestCredentials(): Credentials | null {
		return this.account ? null : this.#creds;
	}

	holdCredentials(creds: Credentials) {
		this.#creds = creds;
		this.hasCredentials = true;
		this.#schedule();
	}

	// accounts keep the theme server-side so it follows them, guests keep it on this device
	setTheme(theme: Theme) {
		applyTheme(theme);
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), theme };
			apiCall('POST', '/app/api/account/settings', { theme }).catch(() => {});
		}
	}

	#applyAccountTheme() {
		const saved = this.#serverSettings?.theme;
		if (isTheme(saved)) paintTheme(saved);
	}

	setWhatsNew(on: boolean) {
		this.whatsNew = on;
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), whatsNew: on };
			apiCall('POST', '/app/api/account/settings', { whatsNew: on }).catch(() => {});
		} else {
			write('local', K.whatsNew, on ? '1' : '0');
		}
	}

	// which gpa figure the mobile home tile leads with, on this device and on the account
	setDefaultGpa(id: DefaultGpa) {
		this.defaultGpa = id;
		writeDefaultGpa(id);
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), defaultGpa: id };
			apiCall('POST', '/app/api/account/settings', { defaultGpa: id }).catch(() => {});
		}
	}

	get hiddenCourses(): { id: string; name: string }[] {
		return (this.rawSnapshot?.courses ?? []).filter((c) => this.hidden.includes(c.id)).map((c) => ({ id: c.id, name: prettyCourse(c.name) }));
	}

	hideCourse(id: string) {
		if (!this.hidden.includes(id)) this.#setHidden([...this.hidden, id]);
	}

	restoreCourse(id: string) {
		this.#setHidden(this.hidden.filter((x) => x !== id));
	}

	restoreAll() {
		this.#setHidden([]);
	}

	#setHidden(ids: string[]) {
		this.hidden = ids;
		writeHiddenCourses(ids);
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), hiddenCourses: ids };
			apiCall('POST', '/app/api/account/settings', { hiddenCourses: ids }).catch(() => {});
		}
	}

	setPhoneGrade(id: PhoneGrade) {
		this.phoneGrade = id;
		writePhoneGrade(id);
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), phoneGrade: id };
			apiCall('POST', '/app/api/account/settings', { phoneGrade: id }).catch(() => {});
		}
	}

	setNotify(kind: NotifyKind, on: boolean) {
		const next = { ...this.notify, [kind]: on };
		this.notify = next;
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), notify: next };
			apiCall('POST', '/app/api/account/settings', { notify: next }).catch(() => {});
		} else {
			write('local', K.notify, next);
		}
	}

	// the one place that decides whether checks run
	#schedule() {
		// checks run whenever there's a login to run them with
		this.autoCheck = this.canRefresh;
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = null;
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.#onVisible);
		this.nextCheckAt = '';
		if (!this.autoCheck) return;
		// server already re-reads skyward in this case, tab just looks at the result
		this.#backgroundHandled = this.account?.tier === 2 && this.features.backgroundSync;
		this.#checkEveryMs = this.#backgroundHandled ? PULL_MS : AUTO_CHECK_MS;
		document.addEventListener('visibilitychange', this.#onVisible);
		// setInterval is throttled in background tabs, so the heartbeat only asks whether a check is due
		this.#timer = setInterval(() => this.#tick(), AUTO_CHECK_HEARTBEAT_MS);
		this.#scheduleNext();
		// a reload or sign-in runs a check straight away if the last one is older than the interval
		this.#tick();
	}

	#tick() {
		if (this.autoCheck && this.#due()) void this.#runCheck();
	}

	// 5, 10, then 20 minutes between tries after failures
	#interval(): number {
		return this.#checkEveryMs * 2 ** Math.min(this.#failures, 2);
	}

	#due(): boolean {
		if (this.syncing || this.outage || this.offline) return false;
		if (!this.lastAttempt) return true;
		return Date.now() - Date.parse(this.lastAttempt) >= this.#interval();
	}

	#markAttempt() {
		this.lastAttempt = new Date().toISOString();
		write('local', K.lastAttempt, this.lastAttempt);
		this.#scheduleNext();
	}

	#markChecked() {
		this.lastChecked = new Date().toISOString();
		write('local', K.lastSync, this.lastChecked);
	}

	#scheduleNext() {
		if (!this.autoCheck) return;
		const base = this.lastAttempt ? Date.parse(this.lastAttempt) : Date.now();
		this.nextCheckAt = new Date(base + this.#interval()).toISOString();
	}

	async #runCheck() {
		if (this.syncing) return;
		this.#markAttempt();
		void this.#checkStatus();
		try {
			if (this.#backgroundHandled) await this.pull(true);
			else await this.sync();
			this.#markChecked();
			this.#failures = 0;
			this.syncError = '';
		} catch (e) {
			this.#failures++;
			if (!navigator.onLine) return this.#scheduleNext();
			this.syncError = errText(e, 'Auto-check failed.');
			// bad password won't fix itself, stop instead of hammering the school's login
			if (/username or password/i.test(this.syncError)) this.forgetCredentials();
			this.#scheduleNext();
		}
	}

	async retrySync(): Promise<void> {
		if (this.syncing) return;
		try {
			await this.sync();
		} catch (e) {
			this.syncError = errText(e, 'Refresh failed.');
		}
	}

	// sent only to the inbox routes, never kept past the tab
	inboxAuth(): { creds: Credentials | null; resume: string | null } {
		return { creds: this.#creds ?? this.#localCreds(), resume: this.#resume };
	}

	// the server never stores this login, so every sync and inbox call carries it
	#localCreds(): Credentials | null {
		if (!this.account?.localLogin) return null;
		const c = read<Partial<Credentials>>('local', K.localLogin);
		return c?.username && c.password ? { username: c.username, password: c.password } : null;
	}

	get hasLocalLogin(): boolean {
		return !!read('local', K.localLogin);
	}

	keepLocalLogin(creds: Credentials) {
		write('local', K.localLogin, creds);
	}

	setLocalLogin(user: Account, creds: Credentials | null) {
		this.account = user;
		if (creds) write('local', K.localLogin, creds);
		else drop('local', K.localLogin);
	}

	async #loadDevice(): Promise<void> {
		this.#owner = await hashUsername(this.account!.username);
		const s = read<DeviceCopy<Snapshot>>('local', K.acctSnap);
		const a = read<DeviceCopy<ChangeSet[]>>('local', K.acctActivity);
		if ((s && s.owner !== this.#owner) || (a && a.owner !== this.#owner)) {
			drop('local', K.acctSnap, K.acctActivity);
			return;
		}
		if (Array.isArray(a?.data)) this.activity = a.data;
		if (s?.data?.version === 3) {
			this.rawSnapshot = s.data;
			this.period = latestPeriod(s.data);
		}
	}

	#saveDevice() {
		if (!this.account?.noStore || !this.#owner) return;
		if (this.rawSnapshot) write('local', K.acctSnap, { owner: this.#owner, data: this.rawSnapshot });
		write('local', K.acctActivity, { owner: this.#owner, data: this.activity });
	}

	#dropDevice() {
		this.#owner = null;
		drop('local', K.acctSnap, K.acctActivity);
	}

	async setNoStore(on: boolean, password: string): Promise<void> {
		const r = await apiCall<{ user: Account }>('POST', '/app/api/account/no-store', { on, password });
		this.account = r.user;
		if (r.user.noStore) {
			void clearOffline();
			this.#owner = await hashUsername(r.user.username);
			this.#saveDevice();
		} else {
			this.#dropDevice();
			this.activity = [];
			this.arrivals = [];
		}
	}

	setResume(resume: string | null) {
		this.#resume = resume;
	}

	forgetCredentials() {
		this.#creds = null;
		drop('local', K.localLogin);
		this.#resume = null;
		this.hasCredentials = false;
		this.#schedule();
	}

	setRemember(on: boolean) {
		this.remember = on;
		if (on) {
			write('local', K.remember, '1');
			this.persistRemembered();
		} else {
			drop('local', K.remember, K.last, K.lastOwner, K.activity);
		}
	}

	setIncognito(on: boolean) {
		this.incognito = on;
		write('local', K.incognito, on ? '1' : '0');
	}

	setHideAvatar(v: boolean) {
		this.hideAvatar = v;
		write('local', K.hideAvatar, v ? '1' : '0');
	}

	setDecoys(v: boolean) {
		this.decoys = v;
		write('local', K.decoys, v ? '1' : '0');
	}

	async setDesktopAlerts(on: boolean): Promise<void> {
		if (on && typeof Notification !== 'undefined') {
			const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
			on = perm === 'granted';
		} else if (on) {
			on = false;
		}
		this.desktopAlerts = on;
		write('local', K.desktop, on ? '1' : '0');
	}

	markSeen() {
		const latest = this.activity[0]?.at ?? '';
		if (latest && latest > this.seenAt) {
			this.seenAt = latest;
			write('local', K.seen, latest);
		}
	}

	dismissToast() {
		this.toast = null;
	}

	async #refreshTutorialOpen(): Promise<void> {
		if (this.serverMode) {
			const seenVersion = typeof this.#serverSettings?.tutorialVersion === 'number' ? this.#serverSettings.tutorialVersion : 0;
			this.tutorialOpen = seenVersion < TUTORIAL_VERSION;
			return;
		}
		if (!this.#guestUsernameHash) {
			this.tutorialOpen = false;
			return;
		}
		const seenVersion = readTutorialLocal().seen[this.#guestUsernameHash] ?? 0;
		this.tutorialOpen = seenVersion < TUTORIAL_VERSION;
	}

	async recordGuestSignIn(username: string): Promise<void> {
		this.#guestUsernameHash = await hashUsername(username);
		await this.#refreshTutorialOpen();
		this.#finishGuest();
	}

	async markTutorialSeen(): Promise<void> {
		this.tutorialOpen = false;
		if (this.serverMode) {
			this.#serverSettings = { ...(this.#serverSettings ?? {}), tutorialVersion: TUTORIAL_VERSION };
			await apiCall('POST', '/app/api/account/settings', { tutorialVersion: TUTORIAL_VERSION }).catch(() => {});
			return;
		}
		if (!this.#guestUsernameHash) return;
		const local = readTutorialLocal();
		local.seen[this.#guestUsernameHash] = TUTORIAL_VERSION;
		writeTutorialLocal(local);
	}

	// matched by username, not "this browser saw a tour", so a sibling's new account still gets one
	async suppressTutorialIfAlreadySeen(skywardUsername: string): Promise<void> {
		if (!this.serverMode) return;
		const hash = await hashUsername(skywardUsername);
		const seenVersion = readTutorialLocal().seen[hash] ?? 0;
		if (seenVersion < TUTORIAL_VERSION) return;
		this.#serverSettings = { ...(this.#serverSettings ?? {}), tutorialVersion: TUTORIAL_VERSION };
		this.tutorialOpen = false;
		await apiCall('POST', '/app/api/account/settings', { tutorialVersion: TUTORIAL_VERSION }).catch(() => {});
	}

	replayTutorial(): void {
		this.tutorialOpen = true;
	}

	async adoptAccount(account: Account, opts: { keep?: boolean } = {}) {
		void clearOffline();
		this.#setOffline(false);
		this.account = account;
		if (!account.localLogin) drop('local', K.localLogin);
		if (!account.noStore) this.#dropDevice();
		if (opts.keep) {
			// guest creds would route the next sync down the guest path, not into the new vault
			this.#creds = null;
			this.#resume = null;
			this.hasCredentials = false;
		} else {
			this.rawSnapshot = null;
			this.activity = [];
		}
		drop('session', K.snap);
		await this.refreshMe().catch(() => {});
		this.#applyWhatsNew();
		this.#applyDefaultGpa();
		this.#applyNotify();
		this.#applyWhatIfSave();
		await this.#refreshTutorialOpen();
		try {
			if (opts.keep && this.serverMode) {
				this.#applyAccountTheme();
				if (this.account?.noStore) {
					this.#owner = await hashUsername(this.account.username);
					this.#saveDevice();
				}
				void this.beginSync();
				this.#schedule();
			} else if (this.serverMode && this.account?.noStore) {
				this.#applyAccountTheme();
				await this.#loadDevice();
				this.#schedule();
			} else if (this.serverMode) {
				this.#schedule();
				this.#applyAccountTheme();
				await this.pull(false);
			}
			this.#openSession();
		} finally {
			this.#settle();
		}
	}

	async changeUsername(username: string, password: string): Promise<void> {
		const r = await apiCall<{ user: Account }>('POST', '/app/api/account/username', { username, password });
		this.account = r.user;
		if (r.user.noStore) {
			this.#owner = await hashUsername(r.user.username);
			this.#saveDevice();
		} else this.#saveOffline();
		// only overwrite the cached login name if one was cached
		if (this.lastUsername) this.lastUsername = r.user.username;
	}

	async signOutAccount() {
		try {
			await apiCall('POST', '/app/api/auth/logout', {});
		} catch {
			// logout is best-effort; local state is cleared either way
		}
		this.account = null;
		this.signOut(true);
	}

	startDemo() {
		this.signOut(false);
		const snap = demoSnapshot();
		this.demo = true;
		this.rawSnapshot = snap;
		this.activity = demoActivity(snap);
		this.period = latestPeriod(snap);
		write('session', K.snap, snap);
		write('session', K.demo, '1');
		this.#finishGuest();
	}

	signOut(forgetDevice = true) {
		this.#setOffline(false);
		if (forgetDevice) void clearOffline();
		this.forgetCredentials();
		this.demo = false;
		drop('session', K.demo);
		this.rawSnapshot = null;
		this.hidden = [];
		this.#setWi({ whatIf: {}, overall: {}, extra: [], order: [] });
		if (this.#wiTimer) clearTimeout(this.#wiTimer);
		this.#wiTimer = null;
		this.#wiDirty = false;
		this.#wiLoaded = false;
		this.toast = null;
		this.syncError = '';
		drop('session', K.snap);
		if (forgetDevice) {
			this.activity = [];
			this.remember = false;
			drop('local', K.remember, K.last, K.lastOwner, K.activity, K.seen, K.session);
			this.#dropDevice();
			dropGuestToken();
		}
	}

	get lastUsername(): string {
		return getRaw('session', K.user) ?? '';
	}
	set lastUsername(v: string) {
		write('session', K.user, v);
	}

	#setWi(w: WhatIfState) {
		this.whatIf = w.whatIf as Record<string, CourseWhatIf>;
		this.overall = w.overall;
		this.extra = w.extra;
		this.wiOrder = w.order;
		this.#extraSeq = Math.max(this.#extraSeq, ...w.extra.map((x) => Number(x.id.replace('extra-', '')) || 0));
	}

	#wiState(): WhatIfState {
		return $state.snapshot({ whatIf: this.whatIf, overall: this.overall, extra: this.extra, order: this.wiOrder }) as WhatIfState;
	}

	#pruneWi(next: Snapshot) {
		const before = this.#wiState();
		const kept = readWhatIfState(before, new Set(next.courses.map((c) => c.id)));
		if (JSON.stringify(kept) === JSON.stringify(before)) return;
		this.#setWi(kept);
		this.#touchWi();
	}

	async #loadWhatIf() {
		this.#wiLoaded = true;
		try {
			const r = await apiCall<{ state: unknown }>('GET', '/app/api/account/whatif');
			if (this.#wiDirty || !r.state || !this.rawSnapshot) return;
			this.#setWi(readWhatIfState(r.state, new Set(this.rawSnapshot.courses.map((c) => c.id))));
		} catch {
			/* the saved copy is a convenience, start empty */
		}
	}

	#touchWi() {
		if (!this.persistWhatIf) return;
		this.#wiDirty = true;
		if (this.#wiTimer) clearTimeout(this.#wiTimer);
		this.#wiTimer = setTimeout(() => void this.#flushWi(), WI_SAVE_MS);
		if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.#wiHide);
	}

	async #flushWi() {
		if (this.#wiTimer) clearTimeout(this.#wiTimer);
		this.#wiTimer = null;
		if (!this.#wiDirty || !this.persistWhatIf) return;
		this.#wiDirty = false;
		const w = this.#wiState();
		await apiCall('POST', '/app/api/account/whatif', { state: hasWhatIfState(w) ? w : null }).then(
			() => {
				this.#wiFailed = false;
				this.#saveOffline();
			},
			() => {
				this.#wiDirty = true;
				// once per failing streak, every later edit retries and would repeat it
				if (!this.#wiFailed) showToast("Couldn't save your what-ifs.", 'error');
				this.#wiFailed = true;
			}
		);
	}

	setWhatIfSave(on: boolean) {
		this.whatIfSave = on;
		if (!this.serverMode) return;
		this.#serverSettings = { ...(this.#serverSettings ?? {}), whatIfSave: on };
		if (!on) {
			if (this.#wiTimer) clearTimeout(this.#wiTimer);
			this.#wiTimer = null;
			this.#wiDirty = false;
		}
		apiCall('POST', '/app/api/account/settings', { whatIfSave: on })
			.then(() => on && this.#touchWi())
			.catch(() => {});
	}

	#wi(courseId: string, period: string): WhatIf<SnapshotAssignment> {
		const course = (this.whatIf[courseId] ??= {});
		const wi = (course[period] ??= { edits: {}, deleted: [], added: [] });
		return wi as WhatIf<SnapshotAssignment>;
	}

	editScore(courseId: string, period: string, id: string, field: 'earned' | 'possible', val: number | null) {
		// UI already disables no-count inputs; guard here too so an edit can't sneak onto one
		const orig = this.rawSnapshot?.courses.find((c) => c.id === courseId)?.periods[period]?.assignments.find((a) => a.id === id);
		if (orig?.noCount) return;
		trackFeature('whatif');
		const wi = this.#wi(courseId, period);
		wi.edits = { ...wi.edits, [id]: { ...wi.edits[id], [field]: val } };
		this.#touchWi();
	}

	revertEdit(courseId: string, period: string, id: string) {
		const wi = this.#wi(courseId, period);
		const { [id]: _drop, ...rest } = wi.edits;
		wi.edits = rest;
		wi.deleted = wi.deleted.filter((d) => d !== id);
		this.#touchWi();
	}

	toggleDelete(courseId: string, period: string, id: string) {
		trackFeature('whatif');
		const wi = this.#wi(courseId, period);
		wi.deleted = wi.deleted.includes(id) ? wi.deleted.filter((d) => d !== id) : [...wi.deleted, id];
		this.#touchWi();
	}

	addHypothetical(courseId: string, period: string, item: Omit<SnapshotAssignment, 'id'>) {
		trackFeature('whatif');
		const wi = this.#wi(courseId, period);
		wi.added = [...wi.added, { ...item, id: `wi-${crypto.randomUUID()}` }];
		this.#touchWi();
	}

	removeHypothetical(courseId: string, period: string, id: string) {
		const wi = this.#wi(courseId, period);
		wi.added = wi.added.filter((a) => a.id !== id);
		this.#touchWi();
	}

	editHypothetical(courseId: string, period: string, id: string, earned: number | null) {
		const wi = this.#wi(courseId, period);
		wi.added = wi.added.map((a) => (a.id === id ? { ...a, earned } : a));
		this.#touchWi();
	}

	setOverall(courseId: string, period: string, percent: number | null) {
		const c = (this.overall[courseId] ??= {});
		if (percent == null) delete c[period];
		else c[period] = percent;
		this.#touchWi();
	}

	resetOverall() {
		this.overall = {};
		this.extra = [];
		this.wiOrder = [];
		this.#touchWi();
	}

	hasOverall(): boolean {
		return this.extra.length > 0 || Object.values(this.overall).some((c) => Object.keys(c).length > 0);
	}

	addExtra(ids: readonly string[]): string {
		const id = `extra-${++this.#extraSeq}`;
		this.extra.push({ id, label: '', level: 'regular' });
		this.wiOrder = [id, ...ids];
		this.#touchWi();
		return id;
	}

	editExtra(id: string, patch: Partial<Pick<ExtraCourse, 'label' | 'level'>>) {
		const x = this.extra.find((e) => e.id === id);
		if (x) Object.assign(x, patch);
		this.#touchWi();
	}

	reorderWi(ids: string[]) {
		this.wiOrder = ids;
		this.#touchWi();
	}

	removeExtra(id: string) {
		this.extra = this.extra.filter((e) => e.id !== id);
		this.wiOrder = this.wiOrder.filter((x) => x !== id);
		delete this.overall[id];
		this.#touchWi();
	}

	resetWhatIf(courseId: string) {
		delete this.whatIf[courseId];
		this.#touchWi();
	}

	// assignment what-ifs only, the part the course sheet's reset clears
	hasEdits(courseId: string): boolean {
		const w = this.whatIf[courseId];
		return !!w && Object.values(w).some((p) => p && (Object.keys(p.edits ?? {}).length || p.deleted?.length || p.added?.length));
	}

	hasWhatIf(courseId: string): boolean {
		return this.hasEdits(courseId) || Object.keys(this.overall[courseId] ?? {}).length > 0;
	}
}

export const app = new AppState();
