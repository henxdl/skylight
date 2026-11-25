// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json, type RequestEvent } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import type { RateLimiter } from '@skylight/ports';
import {
	AuthError,
	FeedbackInvalidError,
	FeedbackNotFoundError,
	MS_BUCKETS,
	SkywardError,
	msBucket,
	type AuthErrorCode,
	type SessionContext,
	type SkywardCredentials,
	type Analytics
} from '@skylight/core';
import { classifyOutage, noteOutage, outageLine, parseNotice, retryAfterSeconds, type Outage } from './health';

// handlers throw HttpFail/AuthError, api() turns them into { error } json
export class HttpFail extends Error {
	constructor(
		readonly status: number,
		message: string,
		readonly headers: Record<string, string> = {},
		cause?: unknown
	) {
		super(message, cause === undefined ? undefined : { cause });
	}
}

const AUTH_STATUS: Record<AuthErrorCode, number> = {
	'invalid-credentials': 401,
	'wrong-password': 401,
	'username-taken': 409,
	'bad-username': 400,
	'username-unchanged': 400,
	'weak-password': 400,
	'skyward-required': 400,
	'skyward-rejected': 400,
	'skyward-unreachable': 502,
	'skyward-taken': 409,
	'skyward-mismatch': 403,
	'no-account': 404,
	'tier-unavailable': 400,
	'no-vault': 403,
	'password-mismatch': 400,
	'local-login': 409,
	'no-store': 409
};

type Handler = (event: RequestEvent) => Promise<Response>;

export const api =
	(handler: Handler): Handler =>
	async (event) => {
		const started = Date.now();
		try {
			return await handler(event);
		} catch (e) {
			const res = failResponse(event, e);
			noteFailure(event, e, res.status);
			return res;
		} finally {
			noteSlow(event, Date.now() - started);
		}
	};

function failResponse(event: RequestEvent, e: unknown): Response {
	if (e instanceof HttpFail) return json({ error: e.message }, { status: e.status, headers: e.headers });
	if (e instanceof AuthError) return json({ error: e.message, code: e.code }, { status: AUTH_STATUS[e.code] });
	const o = e instanceof SkywardError ? null : classifyOutage(e, Date.now());
	if (o && o.reason !== 'unknown') return outageResponse(event, o);
	// never echo internal messages, they can carry request/response text
	console.error('api error', event.url.pathname, errName(e));
	return json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
}

// names come from code, anything odd collapses so request text can't slip in
export const errName = (e: unknown): string => (e instanceof Error && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : typeof e);

export const failCode = (e: unknown): string => (e instanceof SkywardError ? e.kind : e instanceof AuthError ? e.code : 'internal');

const skywardCause = (e: unknown): SkywardError | null =>
	e instanceof SkywardError ? e : e instanceof Error && e.cause instanceof SkywardError ? e.cause : null;

// the route pattern, not the path, so ids in the url never reach analytics
const routeOf = (event: RequestEvent): string => event.route.id?.replace(/^\/app\/api\//, '') ?? 'unknown';

// only slow requests write a row; cron is slow by design
function noteSlow(event: RequestEvent, took: number): void {
	if (took < MS_BUCKETS.api[0] || !event.locals.services) return;
	const route = routeOf(event);
	if (route !== 'cron') record(event, (a) => a.count('api-slow', `${route}:${msBucket('api', took)}`));
}

const UPSTREAM_KINDS: ReadonlySet<string> = new Set(['transport', 'rate-limited']);

// 'stream' is a failure after an ndjson response already went out with a 200
export function noteFailure(event: RequestEvent, e: unknown, status: number | 'stream' | null): void {
	const sky = skywardCause(e);
	const internal = status === 'stream' || (typeof status === 'number' && status >= 500);
	if (!event.locals.services || (!sky && !internal)) return;
	const route = routeOf(event);
	const typed = sky || e instanceof HttpFail || e instanceof AuthError;
	const at = status === 'stream' ? 'stream' : String(status);
	record(event, async (a) => {
		if (sky) await a.count('skyward-error', `${route}:${sky.detail}`);
		// own event, so the skyward-error label stays as the admin page parses it
		if (sky && UPSTREAM_KINDS.has(sky.kind)) await a.count('skyward-upstream', `${route}:${sky.detail}`);
		if (internal && !(sky && status === 'stream')) await a.count('api-5xx', `${route}:${at}${typed ? '' : `:${errName(e)}`}`);
	});
}

export function siteNotice(event: RequestEvent): string | null {
	const pe = (event.platform as { env?: Record<string, unknown> } | undefined)?.env;
	const v = pe?.NOTICE ?? env.NOTICE;
	return parseNotice(typeof v === 'string' ? v : undefined, Date.now());
}

export function outageResponse(event: RequestEvent, o: Outage): Response {
	const now = Date.now();
	noteOutage(o, now);
	console.error('outage', event.url.pathname, o.reason);
	const retry = retryAfterSeconds(o, now);
	const notice = siteNotice(event);
	return json(
		{ error: outageLine(o), code: 'unavailable', reason: o.reason, retryAt: o.retryAt, ...(notice ? { notice } : {}) },
		{ status: 503, headers: retry === null ? {} : { 'retry-after': String(retry) } }
	);
}

// fire-and-forget, keeps running via waitUntil after the response is sent
export function record(event: RequestEvent, fn: (a: Analytics) => Promise<unknown>): void {
	const task = fn(event.locals.services.analytics).catch((e) => console.error('analytics', e instanceof Error ? e.name : typeof e));
	const ctx = (event.platform as { context?: { waitUntil?(p: Promise<unknown>): void } } | undefined)?.context;
	if (ctx?.waitUntil) ctx.waitUntil(task);
}

export function clientIp(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

// client hint when the browser sends one, the user agent otherwise; ipads report a desktop safari and count as desktop
export function isMobile(event: RequestEvent): boolean {
	const hint = event.request.headers.get('sec-ch-ua-mobile');
	if (hint) return hint === '?1';
	return /Mobi|Android|iPhone/.test(event.request.headers.get('user-agent') ?? '');
}

export async function enforce(
	event: RequestEvent,
	key: string,
	limit: number,
	windowSeconds: number,
	limiter: RateLimiter = event.locals.services.limiter
): Promise<void> {
	const r = await limiter.hit(key, limit, windowSeconds);
	if (!r.allowed) {
		throw new HttpFail(429, 'Too many attempts. Please wait a bit and try again.', {
			'retry-after': String(r.retryAfterSeconds)
		});
	}
}

export async function guard(
	event: RequestEvent,
	key: string,
	limit: number,
	windowSeconds: number,
	limiter: RateLimiter = event.locals.services.limiter
): Promise<void> {
	const r = await limiter.peek(key, limit, windowSeconds);
	if (!r.allowed) {
		throw new HttpFail(429, 'Too many attempts. Please wait a bit and try again.', {
			'retry-after': String(r.retryAfterSeconds)
		});
	}
}

export async function strike(
	event: RequestEvent,
	key: string,
	limit: number,
	windowSeconds: number,
	limiter: RateLimiter = event.locals.services.limiter
): Promise<void> {
	await limiter.hit(key, limit, windowSeconds).catch(() => null);
}

// only answers that needed a real skyward login count; a typo caught before that costs nothing, an outage isn't the user's fault
const SIGNUP_STRIKES: ReadonlySet<AuthErrorCode> = new Set(['skyward-rejected', 'skyward-taken']);

// failed attempts only, so a whole classroom behind one school ip can still sign up
function signupKeys(event: RequestEvent, skywardUser: string): Array<[string, number, number]> {
	const ip = clientIp(event);
	const u = skywardUser.toLowerCase();
	return [
		[`signup:skyward:${u}:${ip}`, 5, 900],
		[`signup:skyward-all:${u}`, 25, 900],
		[`signup:fail:ip:${ip}`, 20, 900]
	];
}

export async function guardSignup(event: RequestEvent, skywardUser: string): Promise<void> {
	for (const [k, n, w] of signupKeys(event, skywardUser)) await guard(event, k, n, w);
}

export async function strikeSignup(event: RequestEvent, skywardUser: string, e: unknown): Promise<void> {
	if (!(e instanceof AuthError && SIGNUP_STRIKES.has(e.code))) return;
	for (const [k, n, w] of signupKeys(event, skywardUser)) await strike(event, k, n, w);
}

export function requireSession(event: RequestEvent): SessionContext {
	const s = event.locals.session;
	if (!s) throw new HttpFail(401, 'Please sign in.');
	return s;
}

// 404 not 403, so a non-admin can't tell the admin routes exist
export function requireAdmin(event: RequestEvent): SessionContext {
	const ctx = requireSession(event);
	if (!event.locals.services.isAdmin(ctx.user.email)) throw new HttpFail(404, 'Not found.');
	return ctx;
}

// turns the feedback service's typed errors into HTTP statuses, anything else passes through
export function fromService(e: unknown): unknown {
	if (e instanceof FeedbackInvalidError) return new HttpFail(400, e.message);
	if (e instanceof FeedbackNotFoundError) return new HttpFail(404, e.message);
	return e;
}

export async function readJson<T extends Record<string, unknown>>(event: RequestEvent): Promise<Partial<T>> {
	try {
		const body = await event.request.json();
		if (body && typeof body === 'object' && !Array.isArray(body)) return body as Partial<T>;
	} catch {
		// malformed JSON falls through to the 400 below
	}
	throw new HttpFail(400, 'Expected a JSON body.');
}

export const str = (v: unknown, max = 256): string => (typeof v === 'string' && v.length <= max ? v : '');

export function setSessionCookie(event: RequestEvent, value: string, maxAge: number): void {
	const { name, secure } = event.locals.services.sessionCookie;
	event.cookies.set(name, value, { path: '/', httpOnly: true, secure, sameSite: 'lax', maxAge });
}

export function clearSessionCookie(event: RequestEvent): void {
	const { name, secure } = event.locals.services.sessionCookie;
	event.cookies.delete(name, { path: '/', httpOnly: true, secure, sameSite: 'lax' });
}

export interface UserFlags {
	localLogin: boolean;
	noStore: boolean;
}

export const publicUser = (u: { email: string; tier: number }, f: UserFlags) => ({ username: u.email, tier: u.tier, localLogin: f.localLogin, noStore: f.noStore });

export async function userFlags(event: RequestEvent, userId: string): Promise<UserFlags> {
	const { accounts } = event.locals.services;
	const [localLogin, noStore] = await Promise.all([accounts.localLogin(userId), accounts.noStore(userId)]);
	return { localLogin, noStore };
}

// browser-only login: the skyward login rides along with each request and is never stored
export async function localCreds(event: RequestEvent, ctx: SessionContext, b: { username?: unknown; password?: unknown }): Promise<SkywardCredentials | null> {
	const { accounts } = event.locals.services;
	if (!(await accounts.localLogin(ctx.user.id))) return null;
	const username = str(b.username).trim();
	const password = str(b.password);
	if (!username || !password) throw new HttpFail(400, 'Your Skyward login lives in this browser. Sign in again or turn the setting off.');
	if (!(await accounts.matchesStudent(ctx.user, username))) throw new AuthError('skyward-mismatch');
	return { username, password };
}

// same counters for every login that rides along, or this is a password-guessing proxy
export async function enforceSyncLimits(event: RequestEvent, username: string): Promise<void> {
	const ip = clientIp(event);
	const key = username.toLowerCase();
	await enforce(event, `sync:ip:${ip}`, 24, 600);
	await enforce(event, `sync:skyward:${key}:${ip}`, 12, 600);
	await enforce(event, `sync:skyward-all:${key}`, 30, 600);
}
